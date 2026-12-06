// core/workspace.js
//
// The "workspace" is the one folder that holds everything specific to where
// the toolkit is used: credentials (.env), shared settings (toolkit.config.json),
// course packs, saved sign-in sessions, tokens and run output.
//
// It lives OUTSIDE the code folder, so replacing the code with a newer zip
// never touches it. Resolution order:
//   1. CANVAS_TOOLKIT_HOME environment variable
//   2. ~/canvas-toolkit-local
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CODE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const EXAMPLE_WORKSPACE = path.join(CODE_ROOT, "workspace.example");

export function workspaceDir() {
  const fromEnv = process.env.CANVAS_TOOLKIT_HOME?.trim();
  return path.resolve(fromEnv || path.join(os.homedir(), "canvas-toolkit-local"));
}

/** Absolute path to something inside the workspace. */
export function wsPath(...parts) {
  return path.join(workspaceDir(), ...parts);
}

let envLoaded = false;

/**
 * Load <workspace>/.env into process.env. Values already set in the real
 * environment win, so a one-off `CANVAS_BASE_URL=... npm run ...` still works.
 */
export function loadWorkspaceEnv() {
  if (envLoaded) return;
  envLoaded = true;
  const envFile = wsPath(".env");
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
}

/** Shared, non-secret settings (browser channel, SSO provider, per-tool sections). */
export function loadToolkitConfig() {
  const file = wsPath("toolkit.config.json");
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`Could not read ${file}: ${e.message}`);
  }
}

/** A fresh, timestamped folder under <workspace>/runs/<tool>/ for evidence. */
export function newRunDir(tool) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dir = wsPath("runs", tool, stamp);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Copy workspace.example into the workspace without overwriting anything
 * that already exists. Returns the list of files created.
 */
export function initWorkspace() {
  const created = [];
  const target = workspaceDir();
  const walk = (src, dst) => {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, entry.name);
      const name = entry.name === "env.example" ? ".env" : entry.name;
      const d = path.join(dst, name);
      if (entry.isDirectory()) walk(s, d);
      else if (!fs.existsSync(d)) {
        fs.copyFileSync(s, d);
        created.push(path.relative(target, d));
      }
    }
  };
  walk(EXAMPLE_WORKSPACE, target);
  return created;
}

export function readPackageVersion() {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(CODE_ROOT, "package.json"), "utf8"),
  );
  return pkg.version;
}
