// core/browser/sso.js
// Automated sign-in for test users through the identity provider Canvas sends
// them to. Each provider is a list of steps; "custom" lets the workspace
// config describe its own. Values are never logged, only which step ran.
import { totp } from "./totp.js";

export const PROVIDERS = {
  // Canvas's own login form (SSO bypassed, e.g. /login/canvas)
  canvas: [
    { user: "#pseudonym_session_unique_id", pass: "#pseudonym_session_password", submit: "input[type=submit], button[type=submit]" },
  ],
  // Microsoft Entra ID
  microsoft: [
    { user: "input[name=loginfmt]", submit: "#idSIButton9" },
    { pass: "input[name=passwd]", submit: "#idSIButton9" },
    { optional: true, click: "#idBtn_Back" }, // "Stay signed in?" -> No
  ],
  // Okta Identity Engine, with fallback to the classic widget
  okta: [
    { user: "input[name=identifier], #okta-signin-username", submit: "input[type=submit], #okta-signin-submit" },
    { pass: 'input[name="credentials.passcode"], #okta-signin-password', submit: "input[type=submit], #okta-signin-submit", optional: true },
  ],
  // Google Workspace
  google: [
    { user: "#identifierId, input[type=email]", submit: "#identifierNext" },
    { pass: "input[name=Passwd], input[type=password]", submit: "#passwordNext" },
  ],
};

export function stepsFor(sso = {}) {
  if (sso.provider === "custom") {
    if (!Array.isArray(sso.steps)) throw new Error('sso.provider "custom" needs an sso.steps array');
    return sso.steps;
  }
  const steps = PROVIDERS[sso.provider || "canvas"];
  if (!steps) {
    throw new Error(`Unknown sso.provider "${sso.provider}". Use one of: ${[...Object.keys(PROVIDERS), "custom"].join(", ")}`);
  }
  return steps;
}

/**
 * Fill the sign-in screens until the browser is back on Canvas.
 * Returns { idpHosts }: every non-Canvas host visited, as evidence SSO happened.
 */
export async function automatedLogin(page, { sso = {}, creds, canvasHost, timeoutMs = 30000, log = () => {}, headed = false }) {
  const idpHosts = new Set();
  page.on("framenavigated", (f) => {
    if (f !== page.mainFrame()) return;
    try {
      const h = new URL(f.url()).host;
      if (h && h !== canvasHost) idpHosts.add(h);
    } catch { /* about:blank */ }
  });

  for (const [i, step] of stepsFor(sso).entries()) {
    const label = `login step ${i + 1}`;
    const target = step.user || step.pass || step.click || step.totp;
    try {
      await page.locator(target).first().waitFor({ state: "visible", timeout: step.optional ? 5000 : timeoutMs });
    } catch {
      if (step.optional || onHost(page, canvasHost)) { log(`${label}: skipped (not shown)`); continue; }
      throw new Error(`${label}: expected field "${target}" never appeared on ${redact(page.url())}`);
    }
    if (step.user) await page.locator(step.user).first().fill(creds.username);
    if (step.pass) await page.locator(step.pass).first().fill(creds.password);
    if (step.totp) {
      if (!creds.totpSecret) throw new Error(`${label}: one-time code field found but no TOTP secret configured`);
      await page.locator(step.totp).first().fill(totp(creds.totpSecret));
    }
    const clickSel = step.click || step.submit;
    if (clickSel) await page.locator(clickSel).first().click();
    log(`${label}: ${step.user ? "username " : ""}${step.pass ? "password " : ""}${step.totp ? "one-time code " : ""}${step.click ? "clicked" : "submitted"}`);
  }

  const mfa = sso.mfa || "none";
  const waitMs = mfa === "manual" ? (sso.manualMfaSeconds || 120) * 1000 : timeoutMs;
  if (mfa === "manual" && !onHost(page, canvasHost)) {
    if (!headed) throw new Error('sso.mfa is "manual" but the browser is headless. Re-run with --headed.');
    log(`waiting up to ${waitMs / 1000}s for you to finish MFA in the browser window…`);
  }
  await page
    .waitForURL((u) => u.host === canvasHost && !/\/login(\/|$)/.test(u.pathname), { timeout: waitMs })
    .catch(() => { throw new Error(`never returned to Canvas after login (stuck on ${redact(page.url())})`); });

  return { idpHosts: [...idpHosts] };
}

function onHost(page, host) {
  try { return new URL(page.url()).host === host; } catch { return false; }
}

/** Strip query strings before logging: IdP URLs often carry tokens. */
export function redact(url) {
  try { const u = new URL(url); return `${u.origin}${u.pathname}`; } catch { return url; }
}
