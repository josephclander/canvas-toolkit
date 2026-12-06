// test/core.test.js — shared-core tests, all against the local mock.
//   npm test
// Browser tests need a Chromium: Playwright's own (`npx playwright install
// chromium`), or CHROME_PATH / browser.channel pointing at an installed one.
// They are skipped when no browser can start.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startMock, MOCK } from "../mock/canvas-mock.js";

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "toolkit-test-ws-"));
process.env.CANVAS_TOOLKIT_HOME = ws;
process.env.NO_PROXY = [process.env.NO_PROXY, "127.0.0.1", "localhost"].filter(Boolean).join(",");

const { initWorkspace, workspaceDir } = await import("../core/workspace.js");
const { createCanvasApi } = await import("../core/canvas-api/api.js");
const { readTokenFromDisk, tokenFile } = await import("../core/canvas-api/auth.js");
const { runOAuth2Login } = await import("../core/canvas-api/oauth2-login.js");
const { totp } = await import("../core/browser/totp.js");

// Probe for a browser before any test is registered: every top-level await
// must happen first, or node:test may run the after() hook early.
const { launchBrowser } = await import("../core/browser/launch.js");
const cfg = { browser: { headless: true } };
const browserOk = await launchBrowser(cfg).then(async (b) => (await b.close(), true), () => false);

let mock;
before(async () => { mock = await startMock(); });
after(async () => { await mock.close(); fs.rmSync(ws, { recursive: true, force: true }); });

test("workspace comes from CANVAS_TOOLKIT_HOME", () => {
  assert.equal(workspaceDir(), path.resolve(ws));
});

test("init creates the workspace and never overwrites existing files", () => {
  const first = initWorkspace();
  assert.ok(first.includes(".env"));
  assert.ok(first.includes(path.join("course-packs", "index.json")));
  fs.writeFileSync(path.join(ws, ".env"), "MINE=1\n");
  const second = initWorkspace();
  assert.deepEqual(second, []);
  assert.equal(fs.readFileSync(path.join(ws, ".env"), "utf8"), "MINE=1\n");
});

test("API client with a personal access token", async () => {
  const api = createCanvasApi({ CANVAS_BASE_URL: mock.url, CANVAS_AUTH_MODE: "pat", CANVAS_TOKEN: MOCK.pat });
  const d = await api.courseDetails(101);
  assert.equal(d.name, "Example 1");
  assert.equal(mock.requests.at(-1).userAgent.startsWith("canvas-toolkit/"), true);
});

test("OAuth2 sign-in saves tokens to the workspace, then the API works", async () => {
  const env = { CANVAS_BASE_URL: mock.url, CANVAS_CLIENT_ID: MOCK.clientId, CANVAS_CLIENT_SECRET: MOCK.clientSecret, REDIRECT_URI: "http://127.0.0.1:3998/callback", CANVAS_OAUTH_SCOPE: "url:GET|/api/v1/courses/:id" };
  // Stand in for the person's browser: follow Canvas's redirect back to the local callback.
  const open = async (authUrl) => {
    const r = await fetch(authUrl, { redirect: "manual" });
    await fetch(r.headers.get("location"));
  };
  const saved = await runOAuth2Login({ env, open, log: () => {} });
  assert.equal(saved, tokenFile());
  assert.ok(saved.startsWith(ws));
  assert.match(readTokenFromDisk().access_token, /^mock-access-/);
  const api = createCanvasApi({ ...env, CANVAS_AUTH_MODE: "oauth2" });
  assert.equal((await api.courseSettings(101)).restrict_student_past_view, true);
});

test("TOTP matches the RFC 6238 test vector", () => {
  // secret "12345678901234567890" in base32, T=59s -> 94287082 (8 digits)
  assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", { digits: 8, now: 59_000 }), "94287082");
});

// ---- Browser "course access" -------------------------------------------

const { automatedLogin } = await import("../core/browser/sso.js");
const { saveState, openCanvas, browserStateFile } = await import("../core/browser/session.js");

test("browser: automated sign-in, saved session, reuse and expiry", { skip: !browserOk && "no browser available" }, async () => {
  const env = { CANVAS_BASE_URL: mock.url };

  await assert.rejects(openCanvas({ cfg, env }), /npm run auth:browser/);

  const browser = await launchBrowser(cfg);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(mock.url);
  await automatedLogin(page, { sso: { provider: "canvas" }, creds: { username: MOCK.user, password: MOCK.password }, canvasHost: new URL(mock.url).host, timeoutMs: 5000 });
  await saveState(context);
  await browser.close();
  assert.ok(fs.existsSync(browserStateFile()));

  const s = await openCanvas({ cfg, env });
  assert.equal(await s.page.locator("#global_nav_dashboard_link").isVisible(), true);
  await s.browser.close();

  // A session the server no longer knows about must be reported as expired.
  const fresh = await startMock();
  await assert.rejects(openCanvas({ cfg, env: { CANVAS_BASE_URL: fresh.url } }), /expired/);
  await fresh.close();
});
