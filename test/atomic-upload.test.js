// test/atomic-upload.test.js — atomic-upload against the mock Canvas and its
// made-up Atomic Assessments stand-in. The browser test is skipped when no
// browser can start (see core.test.js).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { startMock, MOCK } from "../mock/canvas-mock.js";

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "toolkit-atomic-ws-"));
process.env.CANVAS_TOOLKIT_HOME = ws;
process.env.NO_PROXY = [process.env.NO_PROXY, "127.0.0.1", "localhost"].filter(Boolean).join(",");

const { initWorkspace } = await import("../core/workspace.js");
const { inspectQtiZip } = await import("../apps/atomic-upload/qti.js");
const { parseCsv } = await import("../apps/atomic-upload/csv.js");
const { planJobs, runAtomicUpload } = await import("../apps/atomic-upload/run.js");
const { checkProfile } = await import("../apps/atomic-upload/assessment.js");
const { createSelectors } = await import("../apps/atomic-upload/selectors.js");
const { launchBrowser } = await import("../core/browser/launch.js");
const { automatedLogin } = await import("../core/browser/sso.js");
const { saveState } = await import("../core/browser/session.js");

const cfg = { browser: { headless: true } };
const browserOk = await launchBrowser(cfg).then(async (b) => (await b.close(), true), () => false);

// ---- Test zips: a tiny writer (stored entries, CRC-32) so no dependency is needed.
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function writeZip(file, files, { deflate = false } = {}) {
  const locals = []; const central = []; let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text); const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const n = Buffer.from(name); const crc = crc32(raw); const method = deflate ? 8 : 0;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data); central.push(ch, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  fs.writeFileSync(file, Buffer.concat([...locals, cd, end]));
  return file;
}

const qtiDir = path.join(ws, "atomic-upload", "qti");
fs.mkdirSync(qtiDir, { recursive: true });
const quiz = (title, id = "g1") => `<questestinterop><assessment ident="${id}" title="${title}"><section ident="root"/></assessment></questestinterop>`;
const good = writeZip(path.join(qtiDir, "quiz-one.zip"), { "imsmanifest.xml": "<manifest/>", "g1/g1.xml": quiz("Module 1 &amp; Intro Quiz") }, { deflate: true });
const nested = writeZip(path.join(qtiDir, "nested.zip"), { "pkg/imsmanifest.xml": "<manifest/>", "pkg/g1/g1.xml": quiz("Nested") });
const two = writeZip(path.join(qtiDir, "two.zip"), { "imsmanifest.xml": "<manifest/>", "a/a.xml": quiz("A", "a"), "b/b.xml": quiz("B", "b") });
const qti2 = writeZip(path.join(qtiDir, "qti2.zip"), { "imsmanifest.xml": "<manifest/>", "test.xml": '<assessmentTest identifier="t" title="Unit Check">' });

const quiet = { log: () => {}, error: () => {}, progress: () => {} };

let mock;
before(async () => { mock = await startMock(); initWorkspace(); });
after(async () => { await mock.close(); fs.rmSync(ws, { recursive: true, force: true }); });

test("QTI checks: good, nested folder, several quizzes, QTI 2.x title, not a zip", () => {
  assert.deepEqual(inspectQtiZip(good), { ok: true, problems: [], titles: ["Module 1 & Intro Quiz"] });
  assert.match(inspectQtiZip(nested).problems.join(), /inside a folder \(pkg\/imsmanifest.xml\)/);
  assert.deepEqual(inspectQtiZip(two).titles, ["A", "B"]);
  assert.deepEqual(inspectQtiZip(qti2).titles, ["Unit Check"]);
  const notZip = path.join(qtiDir, "fake.zip");
  fs.writeFileSync(notZip, "hello");
  assert.match(inspectQtiZip(notZip).problems[0], /not a readable zip/);
  assert.match(inspectQtiZip(path.join(qtiDir, "missing.zip")).problems[0], /file not found/);
});

test("CSV reader handles quotes, commas, BOM and comments", () => {
  const rows = parseCsv('﻿# note\na,b\n"x, y","say ""hi"""\n');
  assert.deepEqual(rows, [{ a: "x, y", b: 'say "hi"' }]);
});

test("profiles and label overrides are checked", () => {
  assert.deepEqual(checkProfile({ settings: [{ label: "Shuffle items", type: "checkbox", value: true }] }), []);
  assert.match(checkProfile({ settings: [{ label: "X", type: "slider", value: 1 }] })[0], /type must be one of/);
  assert.throws(() => createSelectors({ nope: "x" }), /unknown key\(s\) nope/);
  assert.equal(createSelectors({ addContent: "add items" }).labels.addContent.test("Add Items"), true);
});

test("planning a jobs CSV flags every bad row before any browser work", () => {
  const csv = path.join(ws, "atomic-upload", "plan.csv");
  fs.writeFileSync(csv, ["course_id,qti_zip,assessment_title,settings_profile", "101,qti/quiz-one.zip,,default", "abc,qti/nested.zip,,default", "101,qti/two.zip,,nope"].join("\n"));
  const profiles = JSON.parse(fs.readFileSync(path.join(ws, "atomic-upload", "assessment-profiles.json"), "utf8")).profiles;
  const [ok, bad, worse] = planJobs(csv, { profiles, importOnly: false, profilesFile: "profiles.json" });
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.title, "Module 1 & Intro Quiz");
  assert.match(bad.problems.join(), /not a number/);
  assert.match(bad.problems.join(), /inside a folder/);
  assert.match(worse.problems.join(), /2 quizzes/);
  assert.match(worse.problems.join(), /profile "nope" not found/);
});

test("browser: upload, build the assessment and apply a profile on the mock", { skip: !browserOk && "no browser available" }, async () => {
  process.env.CANVAS_BASE_URL = mock.url;
  // Sign in once the way auth:browser would, then save the session to the workspace.
  const browser = await launchBrowser(cfg);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(mock.url);
  await automatedLogin(page, { sso: { provider: "canvas" }, creds: { username: MOCK.user, password: MOCK.password }, canvasHost: new URL(mock.url).host, timeoutMs: 5000 });
  await saveState(context);
  await browser.close();

  mock.atomic.titles["quiz-one.zip"] = "Module 1 & Intro Quiz";
  const csv = path.join(ws, "atomic-upload", "jobs.csv");
  fs.writeFileSync(csv, ["course_id,qti_zip,assessment_title,settings_profile", "101,qti/quiz-one.zip,Module 1 Check,default", "101,qti/nested.zip,,default"].join("\n"));

  const code = await runAtomicUpload(["jobs.csv"], quiet);

  assert.equal(code, 1, "the nested zip row is skipped, so the run reports a problem");
  assert.deepEqual(mock.atomic.imports.map((i) => [i.course, i.name, i.format]), [["101", "quiz-one.zip", "QTI"]]);
  assert.equal(mock.atomic.saves.length, 1);
  const saved = mock.atomic.saves[0];
  assert.equal(saved.activity, "Module 1 & Intro Quiz");
  assert.equal(saved.title, "Module 1 Check");
  const expected = {
    "Create gradebook entry": true, "Points Possible": "10", "Number of allowed attempts": "2",
    "Incomplete attempts": "Automatically submit at close date", "Score to keep": "Highest",
    "Shuffle items": true, "Allow student review": true,
    // not in the profile, so left as the stand-in's defaults
    "Time limit": false, "Auto submit score to gradebook": true,
  };
  for (const [k, v] of Object.entries(expected)) assert.equal(saved.settings[k], v, k);

  const runs = fs.readdirSync(path.join(ws, "runs", "atomic-upload"));
  const results = fs.readFileSync(path.join(ws, "runs", "atomic-upload", runs.at(-1), "results.csv"), "utf8");
  assert.match(results, /"assessment created"/);
  assert.match(results, /"skipped"/);
});

test("browser: a setting that is not on screen stops the save", { skip: !browserOk && "no browser available" }, async () => {
  process.env.CANVAS_BASE_URL = mock.url;
  const profilesFile = path.join(ws, "atomic-upload", "assessment-profiles.json");
  const p = JSON.parse(fs.readFileSync(profilesFile, "utf8"));
  p.profiles.broken = { settings: [{ label: "Points Possible", type: "number", value: 5 }, { label: "No Such Setting", type: "checkbox", value: true }] };
  fs.writeFileSync(profilesFile, JSON.stringify(p));
  mock.atomic.titles["quiz-one.zip"] = "Module 1 & Intro Quiz";
  const csv = path.join(ws, "atomic-upload", "broken.csv");
  fs.writeFileSync(csv, "course_id,qti_zip,settings_profile\n102,qti/quiz-one.zip,broken\n");
  const before = mock.atomic.saves.length;

  const code = await runAtomicUpload([csv], quiet);

  assert.equal(code, 1);
  assert.equal(mock.atomic.saves.length, before, "nothing saved");
  const runs = fs.readdirSync(path.join(ws, "runs", "atomic-upload"));
  const results = fs.readFileSync(path.join(ws, "runs", "atomic-upload", runs.at(-1), "results.csv"), "utf8");
  assert.match(results, /"imported, assessment failed"/);
  assert.match(results, /No Such Setting: not found on screen/);
});
