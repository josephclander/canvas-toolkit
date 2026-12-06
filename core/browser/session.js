// core/browser/session.js
//
// "Course access" for UI tools: one saved Canvas browser session, shared by
// every tool that drives the Canvas UI (UAT demo, Atomic Assessments upload…).
//
//   npm run auth:browser     -> opens a window, you sign in (SSO, MFA), the
//                               session cookies are saved to the workspace
//   openCanvas()             -> tools start already signed in
//
// Passwords are never stored, only the browser session. Delete
// <workspace>/.auth/browser-state.json to sign out.
import fs from "node:fs";
import path from "node:path";
import { launchBrowser } from "./launch.js";
import { wsPath } from "../workspace.js";

export const SIGNED_IN_SELECTOR = "#global_nav_dashboard_link, #menu";

export function browserStateFile() {
  return wsPath(".auth", "browser-state.json");
}

export function canvasBaseUrl(env = process.env) {
  const url = env.CANVAS_BASE_URL?.replace(/\/+$/, "");
  if (!url) throw new Error("Missing CANVAS_BASE_URL in the workspace .env");
  return url;
}

/** Interactive sign-in: a visible window the user completes by hand. */
export async function signInInteractive({ cfg = {}, env = process.env, timeoutMs = 10 * 60 * 1000, log = console.log } = {}) {
  const browser = await launchBrowser(cfg, { headless: false });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(canvasBaseUrl(env));
    log("Sign in to Canvas in the browser window (SSO, MFA, etc).");
    log("Waiting until the Canvas dashboard loads…");
    await page.locator(SIGNED_IN_SELECTOR).first().waitFor({ timeout: timeoutMs });
    return await saveState(context);
  } finally {
    await browser.close();
  }
}

export async function saveState(context) {
  fs.mkdirSync(path.dirname(browserStateFile()), { recursive: true });
  await context.storageState({ path: browserStateFile() });
  try { fs.chmodSync(browserStateFile(), 0o600); } catch { /* Windows */ }
  return browserStateFile();
}

/**
 * Launch a browser that starts signed in with the saved session, and check it
 * is still valid. Throws a clear message if the user needs to sign in again.
 */
export async function openCanvas({ cfg = {}, env = process.env, headless, timeoutMs = 30000 } = {}) {
  const stateFile = browserStateFile();
  if (!fs.existsSync(stateFile)) {
    throw new Error("No saved Canvas session. Run `npm run auth:browser` first.");
  }
  const browser = await launchBrowser(cfg, headless === undefined ? {} : { headless });
  const context = await browser.newContext({ storageState: stateFile, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(timeoutMs);
  await page.goto(canvasBaseUrl(env));
  const signedIn = await page
    .locator(SIGNED_IN_SELECTOR)
    .first()
    .waitFor({ timeout: 10000 })
    .then(() => true, () => false);
  if (!signedIn) {
    await browser.close();
    throw new Error("Saved Canvas session has expired. Run `npm run auth:browser` again.");
  }
  return { browser, context, page };
}
