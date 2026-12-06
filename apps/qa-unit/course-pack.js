// apps/qa-unit/course-pack.js
// Loads the course pack for CANVAS_COURSE_ID from <workspace>/course-packs.
// Same rules and messages as canvas-course-qa-unit's loadLocalConfig.js; the
// only change is that course packs live in the workspace, not the code folder.
import fs from "node:fs";
import path from "node:path";
import { wsPath } from "../../core/workspace.js";

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function loadLocalConfig() {
  const courseId = process.env.CANVAS_COURSE_ID;
  if (!courseId) {
    throw new Error("Missing CANVAS_COURSE_ID. Use `npm run course <id>`.");
  }

  const indexPath = wsPath("course-packs", "index.json");
  if (!fs.existsSync(indexPath)) {
    throw new Error("Missing course-packs/index.json");
  }

  const index = readJson(indexPath);
  const packName = index[String(courseId)];
  if (!packName) {
    throw new Error(`Course ID ${courseId} not found in course-packs/index.json`);
  }

  const configPath = path.resolve(wsPath("course-packs"), packName, "config.json");
  if (!fs.existsSync(configPath)) {
    throw new Error(`Config not found: ${configPath}`);
  }

  return { ...readJson(configPath), courseId: Number(courseId) };
}
