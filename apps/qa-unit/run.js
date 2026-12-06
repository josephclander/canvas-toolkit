// apps/qa-unit/run.js
// Usage: npm run qa-unit <courseId> [-- <jest args>]
// Runs the course QA unit tests for one course pack.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export function runQaUnit(argv) {
  const courseId = argv[0];
  if (!courseId) {
    console.error("Usage: npm run qa-unit <courseId> [-- <jest args>]");
    console.error("Example: npm run qa-unit 600");
    console.error('Example: npm run qa-unit 600 -- --testNamePattern="Course settings"');
    return 1;
  }
  const extra = argv.slice(1);
  const jestArgs = extra[0] === "--" ? extra.slice(1) : extra;
  const jestBin = path.join(path.dirname(require.resolve("jest/package.json")), "bin", "jest.js");

  const { status } = spawnSync(
    process.execPath,
    ["--experimental-vm-modules", "--no-warnings=ExperimentalWarning", jestBin, "--config", path.join(here, "jest.config.mjs"), ...jestArgs],
    { stdio: "inherit", cwd: path.resolve(here, "../.."), env: { ...process.env, CANVAS_COURSE_ID: String(courseId) } },
  );
  return status ?? 1;
}
