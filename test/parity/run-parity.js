// test/parity/run-parity.js
//
// Proves the migrated qa-unit tool gives the same results as the original
// canvas-course-qa-unit app. Both run against the same mock Canvas, with the
// same course packs and credentials, across passing, failing and error cases.
// Jest's JSON results are normalised (paths, stack lines, colours removed) and
// compared test by test, including failure messages and exit codes.
//
//   npm run test:parity                         clones the original from GitHub
//   npm run test:parity -- --original ../canvas-course-qa-unit
//   npm run test:parity -- --report parity-report.md
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startMock, MOCK } from "../../mock/canvas-mock.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ORIGINAL_REPO = "https://github.com/josephclander/canvas-course-qa-unit";
const ORIGINAL_REF = "ff7d950"; // v1.0.1 "Update to use ES Modules"

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const reportFile = opt("--report");

const EXAMPLES = path.join(ROOT, "workspace.example", "course-packs");
const pack = (name) => JSON.parse(fs.readFileSync(path.join(EXAMPLES, name, "config.json"), "utf8"));

const PACKS = {
  index: { 101: "example-course-1", 102: "example-course-2", 103: "partial-pack", 105: "not-in-canvas" },
  "example-course-1": pack("example-course-1"),
  "example-course-2": pack("example-course-2"),
  // startDateRequired / endDateRequired left out: the original treats that as "required"
  "partial-pack": { courseId: 103, expected: { details: { name: "Example 3", blueprint: true }, settings: { discussionsAllowed: true } } },
  "not-in-canvas": { courseId: 105, expected: { details: { name: "Nope" } } },
};

const SCENARIOS = [
  { name: "PAT, course matches its pack", course: 101, auth: "pat" },
  { name: "PAT, course differs from its pack", course: 102, auth: "pat" },
  { name: "PAT, pack leaves out date fields", course: 103, auth: "pat" },
  { name: "PAT, course id not in index.json", course: 999, auth: "pat" },
  { name: "PAT, course not found in Canvas (404)", course: 105, auth: "pat" },
  { name: "PAT, wrong token (401)", course: 101, auth: "pat", token: "wrong-token" },
  { name: "OAuth2, expired token is refreshed", course: 101, auth: "oauth2", tokenFile: { access_token: "expired", refresh_token: MOCK.refreshToken, expires_at: 1 } },
  { name: "OAuth2, refresh token rejected", course: 101, auth: "oauth2", tokenFile: { access_token: "expired", refresh_token: "revoked", expires_at: 1 } },
  { name: "OAuth2, never signed in", course: 101, auth: "oauth2" },
  { name: "No course packs at all", course: 101, auth: "pat", noPacks: true },
];

function sh(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { encoding: "utf8", ...opts });
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${cmdArgs.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
  }
  return r;
}

// The mock runs in this process, so tool runs must be async (spawnSync would
// block the mock from answering).
function run(cmd, cmdArgs, opts) {
  return new Promise((resolve) => {
    const child = spawn(cmd, cmdArgs, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (status) => resolve({ status, output: out }));
  });
}

function prepareOriginal() {
  const given = opt("--original");
  if (given) return path.resolve(given);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qa-unit-original-"));
  console.log(`Cloning original app (${ORIGINAL_REF}) into ${dir}`);
  sh("git", ["clone", "--quiet", ORIGINAL_REPO, dir]);
  sh("git", ["-C", dir, "checkout", "--quiet", ORIGINAL_REF]);
  console.log("Installing its dependencies…");
  sh("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"], { cwd: dir, shell: process.platform === "win32" });
  return dir;
}

function writePacks(dir, noPacks) {
  fs.rmSync(dir, { recursive: true, force: true });
  if (noPacks) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify(PACKS.index));
  for (const [name, cfg] of Object.entries(PACKS)) {
    if (name === "index") continue;
    fs.mkdirSync(path.join(dir, name));
    fs.writeFileSync(path.join(dir, name, "config.json"), JSON.stringify(cfg, null, 2));
  }
}

function baseEnv(mockUrl, s) {
  const env = { ...process.env, CANVAS_BASE_URL: mockUrl, CANVAS_AUTH_MODE: s.auth, FORCE_COLOR: "0" };
  // Keep local mock traffic off any corporate/system proxy.
  env.NO_PROXY = env.no_proxy = [env.NO_PROXY, "127.0.0.1", "localhost"].filter(Boolean).join(",");
  delete env.CANVAS_TOOLKIT_HOME;
  if (s.auth === "pat") env.CANVAS_TOKEN = s.token || MOCK.pat;
  else Object.assign(env, { CANVAS_CLIENT_ID: MOCK.clientId, CANVAS_CLIENT_SECRET: MOCK.clientSecret, REDIRECT_URI: "http://localhost:3999/callback" });
  return env;
}

async function runOriginal(dir, mockUrl, s, out) {
  if (fs.existsSync(path.join(dir, ".env"))) throw new Error(`${dir}/.env exists; remove it so it cannot leak into the comparison`);
  writePacks(path.join(dir, "course-packs"), s.noPacks);
  const tokenPath = path.join(dir, "canvas-course-qa-unit.token.json");
  fs.rmSync(tokenPath, { force: true });
  if (s.tokenFile) fs.writeFileSync(tokenPath, JSON.stringify(s.tokenFile));
  const r = await run(process.execPath, ["tools/run-course.js", String(s.course), "--", "--json", `--outputFile=${out}`], { cwd: dir, env: baseEnv(mockUrl, s) });
  return { status: r.status, output: r.output, packsDir: path.join(dir, "course-packs"), root: dir };
}

async function runMigrated(mockUrl, s, out) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "toolkit-ws-"));
  writePacks(path.join(ws, "course-packs"), s.noPacks);
  if (s.tokenFile) {
    fs.mkdirSync(path.join(ws, ".auth"));
    fs.writeFileSync(path.join(ws, ".auth", "canvas-api-token.json"), JSON.stringify(s.tokenFile));
  }
  const env = { ...baseEnv(mockUrl, s), CANVAS_TOOLKIT_HOME: ws };
  // Run from an unrelated folder to prove nothing depends on the current directory.
  const r = await run(process.execPath, [path.join(ROOT, "bin/toolkit.js"), "qa-unit", String(s.course), "--", "--json", `--outputFile=${out}`], { cwd: os.tmpdir(), env });
  return { status: r.status, output: r.output, packsDir: path.join(ws, "course-packs"), root: ROOT };
}

const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");

function normaliseMessage(msg, run) {
  return stripAnsi(msg)
    .split("\n")
    // Drop stack lines and source excerpts ("> 25 |  throw …", "   |   ^"):
    // those show where the code lives, which is meant to differ.
    .filter((l) => !/^\s+at /.test(l) && !/^\s*>?\s*\d*\s+\|/.test(l))
    .join("\n")
    .split(run.packsDir).join("<PACKS>")
    .split(run.root).join("<ROOT>")
    .replace(/<ROOT>\/(utils\/testAssertions|apps\/qa-unit\/assertions)\.js/g, "<ASSERTIONS>")
    .replace(/<ROOT>\/(utils\/loadLocalConfig|apps\/qa-unit\/course-pack)\.js/g, "<PACKLOADER>")
    .replace(/<ROOT>\/(apps\/qa-unit\/)?tests\//g, "<TESTS>/")
    .trim();
}

function normalise(file, run) {
  if (!fs.existsSync(file)) return { missing: true, status: run.status };
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  return {
    exitCode: run.status,
    success: j.success,
    totals: { suites: j.numTotalTestSuites, failedSuites: j.numFailedTestSuites, tests: j.numTotalTests, passed: j.numPassedTests, failed: j.numFailedTests },
    suites: j.testResults
      .map((t) => ({
        file: path.basename(t.name),
        status: t.status,
        suiteError: normaliseMessage(t.message || "", run),
        tests: t.assertionResults.map((a) => ({ name: a.fullName, status: a.status, failure: a.failureMessages.map((m) => normaliseMessage(m, run)) })),
      }))
      .sort((a, b) => a.file.localeCompare(b.file)),
  };
}

function diff(a, b, at = "") {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return [`${at || "(root)"}: original=${JSON.stringify(a)} migrated=${JSON.stringify(b)}`];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap((k) => diff(a[k], b[k], `${at}${Array.isArray(a) ? `[${k}]` : `.${k}`}`));
}

const originalDir = prepareOriginal();
const mock = await startMock();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "parity-out-"));
const rows = [];
let failures = 0;

try {
  for (const [i, s] of SCENARIOS.entries()) {
    const o = await runOriginal(originalDir, mock.url, s, path.join(tmp, `o${i}.json`));
    const m = await runMigrated(mock.url, s, path.join(tmp, `m${i}.json`));
    const on = normalise(path.join(tmp, `o${i}.json`), o);
    const mn = normalise(path.join(tmp, `m${i}.json`), m);
    const d = diff(on, mn);
    if (d.length) failures++;
    const t = on.totals || {};
    rows.push({ s, same: !d.length, d, summary: on.missing ? `no results (exit ${on.status})` : `${t.passed}/${t.tests} passed, ${t.failedSuites}/${t.suites} suites failed, exit ${on.exitCode}` });
    console.log(`${d.length ? "DIFF" : "same"}  ${s.name}  [${rows.at(-1).summary}]`);
    for (const line of d) console.log(`        ${line.slice(0, 600)}`);
    if (process.env.PARITY_DEBUG && d.length) console.log(o.output, "\n----\n", m.output);
  }
} finally {
  writePacks(path.join(originalDir, "course-packs"), true);
  fs.rmSync(path.join(originalDir, "canvas-course-qa-unit.token.json"), { force: true });
  await mock.close();
}

console.log(failures ? `\n${failures} scenario(s) differ.` : `\nAll ${SCENARIOS.length} scenarios give identical results.`);

if (reportFile) {
  const lines = [
    "# qa-unit parity report",
    "",
    `Original: canvas-course-qa-unit @ ${ORIGINAL_REF}. Migrated: canvas-toolkit ${JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"))).version}. Node ${process.versions.node}. Run ${new Date().toISOString().slice(0, 16)}Z against mock/canvas-mock.js.`,
    "",
    "Compared per test: name, pass/fail, failure message (paths and stack lines removed), suite errors, totals and exit code.",
    "",
    "| Scenario | Original result | Migrated |",
    "|---|---|---|",
    ...rows.map((r) => `| ${r.s.name} | ${r.summary} | ${r.same ? "identical" : "**differs**"} |`),
    "",
  ];
  fs.writeFileSync(reportFile, lines.join("\n"));
  console.log(`Report written to ${reportFile}`);
}

process.exitCode = failures ? 1 : 0;
