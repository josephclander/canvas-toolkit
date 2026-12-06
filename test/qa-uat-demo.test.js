// test/qa-uat-demo.test.js — qa-uat-demo end to end against the mock Canvas
// and its mock identity provider. Skipped when no browser can start.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startMock, MOCK } from "../mock/canvas-mock.js";

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "toolkit-uat-ws-"));
process.env.CANVAS_TOOLKIT_HOME = ws;
process.env.NO_PROXY = [process.env.NO_PROXY, "127.0.0.1", "localhost"].filter(Boolean).join(",");

const { runQaUatDemo } = await import("../apps/qa-uat-demo/run.js");
const { launchBrowser } = await import("../core/browser/launch.js");
const browserCfg = { headless: true }; // CHROME_PATH also works, as in core.test.js
const browserOk = await launchBrowser({ browser: browserCfg }).then(async (b) => (await b.close(), true), () => false);

let mock;
before(async () => { mock = await startMock(); });
after(async () => { await mock.close(); fs.rmSync(ws, { recursive: true, force: true }); });

const SECRET = "uat-secret-value-123";
const studentExpect = {
  loginId: "student", courseId: 101, courseName: "Example 1", role: "student",
  view: { visibleText: ["Welcome to Example 1"], hiddenText: ["Student View", "Settings"], navItems: ["Home", "Modules", "Grades"] },
};

async function run(users, envOverrides = {}, argv = []) {
  const lines = [];
  const env = { CANVAS_BASE_URL: mock.url, UAT_STUDENT_USER: "student", UAT_STUDENT_PASS: MOCK.password, UAT_BAD_PASS: SECRET, ...envOverrides };
  const cfg = { browser: browserCfg, sso: { provider: "microsoft", mfa: "none" }, qaUatDemo: { timeoutSeconds: 8, users } };
  const code = await runQaUatDemo(argv, { env, cfg, log: (m) => lines.push(m) });
  const runs = path.join(ws, "runs", "qa-uat-demo");
  const dir = path.join(runs, fs.readdirSync(runs).sort().at(-1));
  return { code, lines, dir, results: JSON.parse(fs.readFileSync(path.join(dir, "results.json"), "utf8")) };
}

const skip = !browserOk && "no browser available";

test("student signs in through SSO and every check passes", { skip }, async () => {
  const { code, dir, results } = await run([
    { name: "Student", ticket: "T-1", usernameEnv: "UAT_STUDENT_USER", passwordEnv: "UAT_STUDENT_PASS", expect: studentExpect, pages: [{ label: "Modules", path: "/courses/101/modules" }] },
  ]);
  const u = results.users[0];
  assert.equal(code, 0, JSON.stringify(u, null, 2));
  assert.equal(u.pass, true);
  assert.deepEqual(u.idpHosts, [`localhost:${new URL(mock.url).port}`]);
  assert.deepEqual(u.screenshots.map((s) => s.file), ["01-student-after-sign-in-dashboard.png", "02-student-course-home.png", "03-student-modules.png"]);
  for (const f of ["summary.md", "report.html", ...u.screenshots.map((s) => s.file)]) assert.ok(fs.existsSync(path.join(dir, f)), f);
});

test("wrong role and wrong view are reported as failures", { skip }, async () => {
  const { code, results } = await run([
    { name: "Teacher as student", usernameEnv: "UAT_STUDENT_USER", passwordEnv: "UAT_STUDENT_PASS", expect: { ...studentExpect, role: "teacher", view: { visibleText: ["Student View"] } } },
  ]);
  assert.equal(code, 1);
  const failed = results.users[0].checks.filter((c) => !c.pass).map((c) => c.name);
  assert.deepEqual(failed, ["Enrolment role matches", 'Sees "Student View"']);
});

test("a course the user is not enrolled in fails clearly", { skip }, async () => {
  const { results } = await run([
    { name: "Student wrong course", usernameEnv: "UAT_STUDENT_USER", passwordEnv: "UAT_STUDENT_PASS", expect: { courseId: 102 } },
  ]);
  const c = results.users[0].checks.find((x) => x.name.includes("102"));
  assert.equal(c.pass, false);
  assert.match(c.detail, /not visible to this user/);
});

test("bad password stops with an error and never shows the password anywhere", { skip }, async () => {
  const { code, lines, dir, results } = await run([
    { name: "Bad password", usernameEnv: "UAT_STUDENT_USER", passwordEnv: "UAT_BAD_PASS", expect: studentExpect },
  ]);
  assert.equal(code, 1);
  assert.match(results.users[0].error, /never returned to Canvas/);
  assert.ok(results.users[0].screenshots.some((s) => s.label === "Failure state"));
  assert.ok(!lines.join("\n").includes(SECRET), "password in log");
  for (const f of fs.readdirSync(dir).filter((f) => !f.endsWith(".png") && !f.endsWith(".pdf"))) {
    assert.ok(!fs.readFileSync(path.join(dir, f), "utf8").includes(SECRET), `password in ${f}`);
  }
});

test("missing credentials are named by variable", { skip }, async () => {
  const { code, results } = await run([{ name: "No creds", usernameEnv: "NOPE_USER", passwordEnv: "NOPE_PASS" }]);
  assert.equal(code, 1);
  assert.match(results.users[0].error, /NOPE_USER, NOPE_PASS/);
});

test("no users configured exits with usage", async () => {
  const code = await runQaUatDemo([], { env: { CANVAS_BASE_URL: mock.url }, cfg: {}, log: () => {} });
  assert.equal(code, 2);
});
