#!/usr/bin/env node
// bin/toolkit.js — one entry point for every tool in the kit.
//   npm run toolkit -- <command> [args]   (or the npm run shortcuts in package.json)
import fs from "node:fs";
import {
  CODE_ROOT,
  initWorkspace,
  loadToolkitConfig,
  loadWorkspaceEnv,
  readPackageVersion,
  workspaceDir,
  wsPath,
} from "../core/workspace.js";

const [command = "help", ...args] = process.argv.slice(2);

const TOOLS = {
  "qa-unit": {
    about: "Check a course's details and settings against its course pack (Canvas API)",
    run: async (a) => (await import("../apps/qa-unit/run.js")).runQaUnit(a),
  },
  // Planned tools. Each will live in apps/<name>/ and use the shared core.
  "qa-settings": { about: "UI checks of course settings with screenshots" },
  "qa-uat-demo": { about: "sign in as test users and capture a UAT walkthrough" },
  "atomic-upload": { about: "upload QTI packages into Atomic Assessments" },
  "build-program": { about: "build courses/modules from a spec file (replaces Postman)" },
};

const COMMANDS = {
  help,
  version: () => (console.log(readPackageVersion()), 0),
  init,
  doctor,
  "auth:api": authApi,
  "oauth2:login": authApi,
  "auth:browser": authBrowser,
};

function help() {
  console.log(`canvas-toolkit ${readPackageVersion()}

Setup
  npm run init              create your workspace (settings + credentials)
  npm run doctor            check Node, workspace, sign-in and browser
  npm run auth:api          one-time Canvas API sign-in (oauth2 mode)
  npm run auth:browser      sign in to Canvas in a browser window and save the session

Tools`);
  for (const [name, t] of Object.entries(TOOLS)) {
    console.log(`  ${name.padEnd(16)}${t.run ? "" : "(planned) "}${t.about}`);
  }
  console.log(`
Example
  npm run qa-unit 12345

Workspace: ${workspaceDir()}
  (set CANVAS_TOOLKIT_HOME to use a different folder)`);
  return 0;
}

function init() {
  const created = initWorkspace();
  console.log(`Workspace: ${workspaceDir()}`);
  if (created.length) {
    console.log("Created:");
    for (const f of created) console.log(`  ${f}`);
  } else {
    console.log("Nothing to create; your existing files were left as they are.");
  }
  console.log("\nNext: fill in .env and toolkit.config.json there, then run `npm run doctor`.");
  return 0;
}

async function authApi() {
  loadWorkspaceEnv();
  const { runOAuth2Login } = await import("../core/canvas-api/oauth2-login.js");
  await runOAuth2Login();
  return 0;
}

async function authBrowser() {
  loadWorkspaceEnv();
  const { signInInteractive } = await import("../core/browser/session.js");
  const file = await signInInteractive({ cfg: loadToolkitConfig() });
  console.log(`Signed in. Session saved to ${file}`);
  return 0;
}

async function doctor() {
  let problems = 0;
  const ok = (m) => console.log(`  ok    ${m}`);
  const warn = (m) => console.log(`  warn  ${m}`);
  const bad = (m) => (problems++, console.log(`  FAIL  ${m}`));

  console.log(`canvas-toolkit ${readPackageVersion()} at ${CODE_ROOT}\n`);

  const [maj, min] = process.versions.node.split(".").map(Number);
  if (maj > 20 || (maj === 20 && min >= 12)) ok(`Node ${process.versions.node}`);
  else bad(`Node ${process.versions.node}: needs 20.12 or newer`);

  if (fs.existsSync(`${CODE_ROOT}/node_modules/jest`)) ok("dependencies installed");
  else bad("dependencies missing: run `npm ci` (or use the release zip that includes them)");

  const ws = workspaceDir();
  if (!fs.existsSync(ws)) {
    bad(`workspace ${ws} does not exist: run \`npm run init\``);
  } else {
    ok(`workspace ${ws}`);
    if (ws.startsWith(CODE_ROOT)) warn("workspace is inside the code folder; it would be lost when you replace the code with a new zip");
    loadWorkspaceEnv();
    const env = process.env;
    if (!fs.existsSync(wsPath(".env"))) bad(".env missing in workspace");
    else ok(".env found");
    if (!env.CANVAS_BASE_URL || env.CANVAS_BASE_URL.includes("xxx")) bad("CANVAS_BASE_URL not set");
    else ok(`Canvas: ${env.CANVAS_BASE_URL}`);
    if (env.CANVAS_AUTH_MODE === "pat") {
      env.CANVAS_TOKEN && env.CANVAS_TOKEN !== "replace_me" ? ok("API auth: personal access token set") : bad("CANVAS_TOKEN not set");
    } else if (env.CANVAS_AUTH_MODE === "oauth2") {
      const { readTokenFromDisk } = await import("../core/canvas-api/auth.js");
      readTokenFromDisk() ? ok("API auth: oauth2 token saved") : warn("API auth: no oauth2 token yet, run `npm run auth:api`");
    } else warn("CANVAS_AUTH_MODE not set (needed for API tools)");
    if (!env.CANVAS_USER_AGENT || env.CANVAS_USER_AGENT.startsWith("your-")) warn("CANVAS_USER_AGENT not set: Canvas asks API clients to identify themselves");
    if (fs.existsSync(wsPath("course-packs", "index.json"))) ok("course-packs/index.json found");
    else warn("no course-packs/index.json (needed for qa-unit)");
    const { browserStateFile } = await import("../core/browser/session.js");
    fs.existsSync(browserStateFile()) ? ok("browser session saved") : warn("no browser session yet (only needed for UI tools): `npm run auth:browser`");
  }

  const cfg = loadToolkitConfig();
  const { launchBrowser, browserLabel } = await import("../core/browser/launch.js");
  const which = browserLabel(cfg);
  try {
    const browser = await launchBrowser(cfg, { headless: true });
    ok(`browser launches: ${which}`);
    await browser.close();
  } catch (e) {
    warn(`browser did not launch: ${which} (only needed for UI tools)`);
    const ch = cfg.browser?.channel || "chrome";
    if (process.env.CHROME_PATH) warn("  check that CHROME_PATH points at chrome.exe / msedge.exe");
    else if (ch === "chrome") warn('  Google Chrome was not found. Install Chrome, or set "browser": { "channel": "msedge" } in toolkit.config.json to use Edge');
    else if (ch === "msedge") warn("  Microsoft Edge was not found. Install Edge, or set the channel back to \"chrome\"");
    else if (ch === "chromium") warn("  run `npx playwright install chromium`, or set the channel to \"chrome\" to use installed Chrome");
    warn(`  detail: ${e.message.split("\n")[0]}`);
  }

  console.log(problems ? `\n${problems} problem(s) to fix.` : "\nAll required checks passed.");
  return problems ? 1 : 0;
}

let code;
try {
  if (COMMANDS[command]) code = await COMMANDS[command](args);
  else if (TOOLS[command]?.run) {
    loadWorkspaceEnv();
    code = await TOOLS[command].run(args);
  } else if (TOOLS[command]) {
    console.error(`${command} is planned but not built yet.`);
    code = 2;
  } else {
    console.error(`Unknown command "${command}".\n`);
    help();
    code = 2;
  }
} catch (e) {
  console.error(e.message);
  code = 1;
}
process.exitCode = code;
