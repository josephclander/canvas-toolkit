// apps/atomic-upload/run.js
//
// For each row of a jobs CSV: upload a QTI zip into Atomic Assessments in a
// Canvas course, then build an assessment from the imported activity
// ("New from existing activity") and apply a settings profile.
//
//   npm run atomic-upload -- <jobs.csv> [--dry-run] [--import-only] [--pause] [--headed]
//   npm run atomic-upload -- --record <courseId>
//
// Client settings (tool id, labels, assessment profiles) come from the
// workspace. Screenshots and results.csv go to <workspace>/runs/atomic-upload/.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { loadToolkitConfig, newRunDir, wsPath } from "../../core/workspace.js";
import { openCanvas, canvasBaseUrl, browserStateFile } from "../../core/browser/session.js";
import { screenshot } from "../../core/evidence.js";
import { readCsv, toCsv } from "./csv.js";
import { inspectQtiZip } from "./qti.js";
import { createSelectors, TOOL_FRAME } from "./selectors.js";
import { buildAssessment, checkProfile } from "./assessment.js";

const USAGE = `Usage:
  npm run atomic-upload -- <jobs.csv> [--dry-run] [--import-only] [--pause] [--headed]
  npm run atomic-upload -- --record <courseId>

jobs.csv columns: course_id, qti_zip, assessment_title, settings_profile, activity_name
(only course_id and qti_zip are required). A relative jobs.csv path is looked up
in the current folder, then in <workspace>/atomic-upload/.`;

export const DEFAULTS = {
  toolExternalToolId: null,
  importTimeoutSeconds: 300,
  saveTimeoutSeconds: 60,
  profilesFile: "atomic-upload/assessment-profiles.json",
  labels: {},
};

const OK_STATUSES = new Set(["valid", "imported", "assessment created"]);

function resolveInput(p) {
  if (path.isAbsolute(p) || fs.existsSync(p)) return path.resolve(p);
  const inWs = wsPath("atomic-upload", p);
  return fs.existsSync(inWs) ? inWs : path.resolve(p);
}

function loadProfiles(opts) {
  const file = path.isAbsolute(opts.profilesFile) ? opts.profilesFile : wsPath(opts.profilesFile);
  if (!fs.existsSync(file)) return { file, profiles: null };
  try {
    return { file, profiles: JSON.parse(fs.readFileSync(file, "utf8")).profiles || {} };
  } catch (e) {
    throw new Error(`Could not read ${file}: ${e.message}`);
  }
}

/** Reads and checks every row. No browser needed. */
export function planJobs(csvFile, { profiles, importOnly, profilesFile }) {
  const base = path.dirname(csvFile);
  return readCsv(csvFile).map((row, i) => {
    const job = {
      n: i + 1,
      courseId: String(row.course_id || "").trim(),
      zip: row.qti_zip ? path.resolve(base, row.qti_zip.trim()) : "",
      title: (row.assessment_title || "").trim(),
      profileName: (row.settings_profile || "").trim() || "default",
      activityName: (row.activity_name || "").trim(),
      problems: [],
    };
    let readable = false;
    if (!/^\d+$/.test(job.courseId)) job.problems.push(`course_id "${job.courseId}" is not a number`);
    if (!job.zip) job.problems.push("qti_zip is empty");
    else {
      const q = inspectQtiZip(job.zip);
      job.problems.push(...q.problems);
      readable = !/^(file not found|not a readable zip)/.test(q.problems[0] || "");
      if (q.titles.length > 1) job.problems.push(`zip holds ${q.titles.length} quizzes (${q.titles.join(" | ")}); expected one quiz per file`);
      if (!job.activityName) job.activityName = q.titles[0] || "";
    }
    if (!importOnly) {
      if (!job.activityName && readable) job.problems.push("could not read the quiz title from the zip; fill in activity_name");
      const profile = profiles?.[job.profileName];
      if (!profile) job.problems.push(`settings profile "${job.profileName}" not found in ${profilesFile}`);
      else job.problems.push(...checkProfile(profile).map((p) => `profile "${job.profileName}": ${p}`));
    }
    if (!job.title) job.title = job.activityName;
    return job;
  });
}

async function openTool(page, S, opts, courseId) {
  const base = canvasBaseUrl();
  if (opts.toolExternalToolId) {
    await page.goto(`${base}/courses/${courseId}/external_tools/${opts.toolExternalToolId}`);
  } else {
    await page.goto(`${base}/courses/${courseId}`);
    await S.toolNavLink(page).click();
  }
  await page.locator(TOOL_FRAME).first().waitFor({ timeout: 60000 });
  return page.frameLocator(TOOL_FRAME).first();
}

async function chooseFormat(f, S) {
  // The format picker may be a dropdown or a set of tabs.
  const select = S.formatSelect(f);
  if (await select.count()) {
    const tag = await select.evaluate((el) => el.tagName.toLowerCase());
    if (tag === "select") {
      const options = await select.locator("option").allTextContents();
      const match = options.find((o) => S.labels.importFormat.test(o.trim()));
      if (!match) throw new Error(`no import format matching ${S.labels.importFormat} (options: ${options.join(", ")})`);
      await select.selectOption({ label: match.trim() });
      return;
    }
    await select.click();
    await S.formatOption(f).click();
    return;
  }
  await S.formatTab(f).click();
}

async function runJob({ page, S, opts, profiles, job, runDir, importOnly, io }) {
  const dir = path.join(runDir, `${String(job.n).padStart(3, "0")}-course${job.courseId}-${path.basename(job.zip, ".zip")}`.replace(/[^\w.-]+/g, "-"));
  fs.mkdirSync(dir, { recursive: true });
  let index = 0;
  let stage = "import";
  let f;

  const step = async (label, fn) => {
    index++;
    io.progress(`   ${String(index).padStart(2, "0")} ${label} … `);
    try {
      await fn();
      await screenshot(page, { dir, index, label, fullPage: true });
      io.log("ok");
    } catch (e) {
      await screenshot(page, { dir, index, label: `${label} FAILED`, fullPage: true }).catch(() => {});
      io.log("FAILED");
      e.message = `step "${label}" failed: ${e.message.split("\n")[0]}`;
      throw e;
    }
  };

  try {
    await step("open tool", async () => { f = await openTool(page, S, opts, job.courseId); });
    await step("open content manager", async () => {
      if (!(await S.contentManager(f).isVisible().catch(() => false))) await S.mainMenuButton(f).click();
      await S.contentManager(f).click();
    });
    await step("open add content", async () => {
      if (!(await S.addContent(f).isVisible().catch(() => false))) await S.contentMoreOptions(f).click();
      await S.addContent(f).click();
    });
    await step("choose qti format", () => chooseFormat(f, S));
    await step("attach file", async () => {
      const input = S.fileInput(f);
      if (await input.count()) return input.setInputFiles(job.zip);
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), S.selectFileButton(f).click()]);
      await chooser.setFiles(job.zip);
    });
    await step("click upload", () => S.uploadButton(f).click());
    await step("wait for import", async () => {
      const timeout = opts.importTimeoutSeconds * 1000;
      const outcome = await Promise.race([
        S.importDone(f).waitFor({ timeout }).then(() => "ok"),
        S.importFailed(f).waitFor({ timeout }).then(async () => `Atomic Assessments said: ${await S.importFailed(f).innerText()}`),
      ]);
      if (outcome !== "ok") throw new Error(outcome);
    });
    if (importOnly) return { status: "imported", detail: "" };

    stage = "assessment";
    await step("back to assessments", async () => { f = await openTool(page, S, opts, job.courseId); });
    await buildAssessment({
      f, S, step,
      activityName: job.activityName,
      title: job.title,
      profile: profiles[job.profileName],
      timeoutMs: opts.saveTimeoutSeconds * 1000,
    });
    return { status: "assessment created", detail: "" };
  } catch (e) {
    if (opts.pause) {
      io.log("   Paused. Look at the browser, then press Resume in the Playwright Inspector.");
      await page.pause();
    }
    // The import worked but the assessment didn't: re-running the row would import twice.
    return { status: stage === "import" ? "failed" : "imported, assessment failed", detail: e.message };
  }
}

function record(courseId, cfg, opts) {
  if (!/^\d+$/.test(courseId || "")) { console.error("Usage: npm run atomic-upload -- --record <courseId>"); return 1; }
  if (!fs.existsSync(browserStateFile())) { console.error("No saved Canvas session. Run `npm run auth:browser` first."); return 1; }
  const base = canvasBaseUrl();
  const url = opts.toolExternalToolId ? `${base}/courses/${courseId}/external_tools/${opts.toolExternalToolId}` : `${base}/courses/${courseId}`;
  const args = ["playwright", "codegen", "--load-storage", browserStateFile()];
  if (cfg.browser?.channel) args.push("--channel", cfg.browser.channel);
  console.log("Click through one import by hand. The Inspector shows the name of each button you click;");
  console.log("put any that differ under atomicUpload.labels in toolkit.config.json.");
  return new Promise((resolve) => {
    spawn("npx", [...args, url], { stdio: "inherit", shell: process.platform === "win32" }).on("exit", (c) => resolve(c ?? 1));
  });
}

/** io lets tests silence output; by default it prints to the terminal. */
export async function runAtomicUpload(argv, io = { log: console.log, error: console.error, progress: (t) => process.stdout.write(t) }) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const positional = argv.filter((a) => !a.startsWith("--"));
  const cfg = loadToolkitConfig();
  const opts = { ...DEFAULTS, ...(cfg.atomicUpload || {}), pause: flags.has("--pause") };

  if (flags.has("--record")) return record(positional[0], cfg, opts);
  if (!positional[0] || flags.has("--help")) { io.error(USAGE); return positional[0] ? 0 : 1; }

  const importOnly = flags.has("--import-only");
  const dryRun = flags.has("--dry-run");
  const csvFile = resolveInput(positional[0]);
  if (!fs.existsSync(csvFile)) { io.error(`Jobs file not found: ${positional[0]}`); return 1; }

  const S = createSelectors(opts.labels);
  const { file: profilesFile, profiles } = importOnly ? { file: "", profiles: {} } : loadProfiles(opts);
  if (!importOnly && !profiles) {
    io.error(`No assessment profiles at ${profilesFile}. Run \`npm run init\` to get the example, or use --import-only.`);
    return 1;
  }

  const jobs = planJobs(csvFile, { profiles, importOnly, profilesFile });
  io.log(`Checking ${jobs.length} row(s) from ${csvFile}`);
  for (const j of jobs) {
    io.log(`${j.problems.length ? "FAIL" : "OK  "} #${j.n} course ${j.courseId} ${path.basename(j.zip)}`
      + (j.activityName ? ` -> "${j.title}"${importOnly ? " (import only)" : ` [${j.profileName}]`}` : "")
      + (j.problems.length ? `\n     - ${j.problems.join("\n     - ")}` : ""));
  }

  const runDir = newRunDir("atomic-upload");
  const results = jobs.filter((j) => j.problems.length).map((j) => ({ ...j, status: "skipped", detail: j.problems.join("; ") }));
  const ready = jobs.filter((j) => !j.problems.length);

  if (dryRun || !ready.length) {
    for (const j of ready) results.push({ ...j, status: dryRun ? "valid" : "not run", detail: "" });
  } else {
    const headless = opts.pause || flags.has("--headed") ? false : undefined;
    const { browser, page } = await openCanvas({ cfg, headless });
    try {
      for (const job of ready) {
        io.log(`\n#${job.n} course ${job.courseId}: ${path.basename(job.zip)}`);
        const r = await runJob({ page, S, opts, profiles, job, runDir, importOnly, io });
        io.log(`   => ${r.status}${r.detail ? ` (${r.detail})` : ""}`);
        results.push({ ...job, ...r });
      }
    } finally {
      await browser.close();
    }
  }

  results.sort((a, b) => a.n - b.n);
  const header = ["n", "courseId", "zip", "activityName", "title", "profileName", "status", "detail"];
  fs.writeFileSync(path.join(runDir, "results.csv"), toCsv(header, results.map((r) => ({ ...r, profileName: importOnly ? "" : r.profileName }))));
  io.log(`\nResults and screenshots: ${runDir}`);
  return results.every((r) => OK_STATUSES.has(r.status)) ? 0 : 1;
}
