// apps/qa-uat-demo/run.js
// Usage: npm run qa-uat-demo [-- --user "<name>"] [--headed] [--full-page]
//
// Signs in as each test user listed under "qaUatDemo.users" in the workspace's
// toolkit.config.json, checks they land in the right course with the right
// role and view, and saves stamped screenshots plus a report to
// <workspace>/runs/qa-uat-demo/<timestamp>/.
//
// Credentials come only from the workspace .env, by the variable names the
// config gives (usernameEnv/passwordEnv/totpSecretEnv). Values are never logged.
import fs from "node:fs";
import path from "node:path";
import { loadToolkitConfig, newRunDir } from "../../core/workspace.js";
import { launchBrowser } from "../../core/browser/launch.js";
import { automatedLogin, redact } from "../../core/browser/sso.js";
import { canvasBaseUrl, browserStateFile } from "../../core/browser/session.js";
import { screenshot } from "../../core/evidence.js";
import { checkIdentity, checkCourse, checkView } from "./checks.js";
import { writeReports } from "./report.js";

const USAGE = `Usage: npm run qa-uat-demo [-- --user "<name>"] [--headed] [--full-page]

Test users are listed under "qaUatDemo.users" in <workspace>/toolkit.config.json.`;

function parseArgs(argv) {
  const a = argv[0] === "--" ? argv.slice(1) : argv;
  const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
  return { user: opt("--user"), headed: a.includes("--headed"), fullPage: a.includes("--full-page"), help: a.includes("--help") };
}

export async function runQaUatDemo(argv = [], { env = process.env, cfg = loadToolkitConfig(), log = console.log } = {}) {
  const args = parseArgs(argv);
  if (args.help) return (log(USAGE), 0);

  const tool = cfg.qaUatDemo || {};
  const all = tool.users || [];
  if (!all.length) {
    console.error(`No test users configured.\n\n${USAGE}\nSee apps/qa-uat-demo/README.md for the format.`);
    return 2;
  }
  const users = all.filter((u) => !args.user || u.name === args.user);
  if (!users.length) {
    console.error(`No test user named "${args.user}". Configured: ${all.map((u) => u.name).join(", ")}`);
    return 2;
  }

  const base = canvasBaseUrl(env);
  const canvasHost = new URL(base).host;
  const sso = cfg.sso || { provider: "canvas" };
  const headed = args.headed || sso.mfa === "manual";
  const timeoutMs = (tool.timeoutSeconds || 30) * 1000;
  const dir = newRunDir("qa-uat-demo");
  const run = { canvasUrl: base, startedAt: new Date().toISOString(), users: [] };

  const browser = await launchBrowser(cfg, headed ? { headless: false } : {});
  try {
    for (const u of users) run.users.push(await runUser(u, { browser, base, canvasHost, sso, headed, timeoutMs, dir, env, fullPage: args.fullPage || tool.fullPage, loginPath: tool.loginPath, log }));
  } finally {
    await browser.close();
  }

  // PDF printing needs a headless Chromium, whatever the run used.
  const printer = await launchBrowser(cfg, { headless: true }).catch(() => null);
  await writeReports(printer, dir, run);
  await printer?.close();

  const passed = run.users.filter((u) => u.pass).length;
  log(`\n${passed}/${run.users.length} test users passed. Evidence in ${dir}`);
  return passed === run.users.length ? 0 : 1;
}

async function runUser(u, { browser, base, canvasHost, sso, headed, timeoutMs, dir, env, fullPage, loginPath, log: out }) {
  const log = (m) => out(`  [${u.name}] ${m}`);
  out(`\n▶ ${u.name}`);
  const result = { name: u.name, ticket: u.ticket, checks: [], screenshots: [], pass: false };

  // Either automated SSO with this user's credentials, or the saved session
  // from `npm run auth:browser` (for users whose MFA can't be automated).
  let creds;
  if (!u.useSavedSession) {
    creds = { username: env[u.usernameEnv], password: env[u.passwordEnv], totpSecret: u.totpSecretEnv ? env[u.totpSecretEnv] : undefined };
    const missing = [[u.usernameEnv, creds.username], [u.passwordEnv, creds.password]].filter(([, v]) => !v).map(([k]) => k || "(usernameEnv/passwordEnv not set in config)");
    if (missing.length) {
      result.error = `Missing in the workspace .env: ${missing.join(", ")}`;
      log(result.error);
      return result;
    }
  } else if (!fs.existsSync(browserStateFile())) {
    result.error = "useSavedSession is set but there is no saved session. Run `npm run auth:browser` first.";
    log(result.error);
    return result;
  }

  // A fresh context per user: no cookies shared between test users.
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...(u.useSavedSession ? { storageState: browserStateFile() } : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(timeoutMs);
  let n = 0;
  const snap = async (label, full = fullPage) => {
    const s = await screenshot(page, {
      dir, index: ++n, label, prefix: u.name, fullPage: full,
      banner: `QA evidence${u.ticket ? ` · ${u.ticket}` : ""} · ${u.name} · ${label} · ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC · ${redact(page.url())}`,
    });
    result.screenshots.push({ ...s, file: path.basename(s.file), url: redact(s.url) });
  };

  try {
    if (u.useSavedSession) {
      await page.goto(base);
      const ok = !new URL(page.url()).pathname.startsWith("/login");
      result.checks.push({ name: "Saved session still signed in", pass: ok, detail: ok ? "used the session from npm run auth:browser" : "session expired: run npm run auth:browser" });
      if (!ok) throw new Error("Saved Canvas session has expired. Run `npm run auth:browser` again.");
    } else {
      const start = base + (loginPath || "/login");
      await page.goto(start);
      log(`opened ${redact(start)}`);
      const { idpHosts } = await automatedLogin(page, { sso, creds, canvasHost, timeoutMs, log, headed });
      result.idpHosts = idpHosts;
      const ssoExpected = (sso.provider || "canvas") !== "canvas";
      result.checks.push({
        name: "SSO sign-in completed",
        pass: !ssoExpected || idpHosts.length > 0,
        detail: idpHosts.length
          ? `signed in via ${idpHosts.join(" → ")} and returned to ${canvasHost}`
          : `signed in on ${canvasHost} directly${ssoExpected ? " (expected a hand-off to the identity provider)" : ""}`,
      });
    }
    await page.waitForLoadState("networkidle").catch(() => {});
    await snap("After sign-in (dashboard)");

    const e = u.expect || {};
    result.checks.push(await checkIdentity(page, base, e));
    if (e.courseId) result.checks.push(...(await checkCourse(page, base, e)));

    const landing = e.landingPath || (e.courseId ? `/courses/${e.courseId}` : null);
    if (landing) {
      await page.goto(base + landing);
      await page.waitForLoadState("networkidle").catch(() => {});
      const ok = new URL(page.url()).pathname.startsWith(landing.split("?")[0]);
      result.checks.push({ name: `Opens ${landing}`, pass: ok, detail: ok ? "page loaded" : `redirected to ${redact(page.url())}` });
      result.checks.push(...(await checkView(page, e)));
      await snap("Course home");
    }
    for (const p of u.pages || []) {
      await page.goto(base + p.path);
      await page.waitForLoadState("networkidle").catch(() => {});
      await snap(p.label || p.path, p.fullPage ?? fullPage);
    }
  } catch (err) {
    result.error = err.message.split("\n")[0];
    log(`ERROR ${result.error}`);
    await snap("Failure state").catch(() => {});
  } finally {
    await context.close();
  }
  result.pass = !result.error && result.checks.length > 0 && result.checks.every((c) => c.pass);
  for (const c of result.checks) log(`${c.pass ? "✔" : "✘"} ${c.name}: ${c.detail}`);
  return result;
}
