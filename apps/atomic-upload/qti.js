// apps/atomic-upload/qti.js
// Checks a QTI zip before upload and reads its quiz titles.
//
// Rules from Atomic Jolt's import troubleshooting notes: imsmanifest.xml must be
// at the root of the zip (zip the folder's contents, not the folder), otherwise
// the import fails with "Unknown file format".
import fs from "node:fs";
import { readZip } from "./zip.js";

const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();

/** Quiz titles from QTI 1.2 (<assessment title>, assessment_meta.xml) or QTI 2.x (<assessmentTest title>). */
export function titlesFromEntries(entries) {
  const titles = new Set();
  for (const e of entries) {
    if (!/\.xml$/i.test(e.name) || /(^|\/)imsmanifest\.xml$/i.test(e.name)) continue;
    const xml = e.read().toString("utf8");
    let m;
    if ((m = xml.match(/<assessment\b[^>]*\btitle="([^"]*)"/i))) titles.add(decode(m[1]));
    else if ((m = xml.match(/<assessmentTest\b[^>]*\btitle="([^"]*)"/i))) titles.add(decode(m[1]));
    else if (/assessment_meta\.xml$/i.test(e.name) && (m = xml.match(/<title>([^<]*)<\/title>/i))) titles.add(decode(m[1]));
  }
  return [...titles].filter(Boolean);
}

/** Returns { ok, problems, titles }. Never throws for a bad file. */
export function inspectQtiZip(file) {
  if (!fs.existsSync(file)) return { ok: false, problems: [`file not found: ${file}`], titles: [] };
  const problems = [];
  if (!/\.zip$/i.test(file)) problems.push("file does not end in .zip");
  let entries;
  try {
    entries = readZip(file);
  } catch (e) {
    return { ok: false, problems: [`not a readable zip: ${e.message}`], titles: [] };
  }
  const names = entries.map((e) => e.name);
  if (!names.includes("imsmanifest.xml")) {
    const nested = names.find((n) => /(^|\/)imsmanifest\.xml$/i.test(n));
    problems.push(nested
      ? `imsmanifest.xml is inside a folder (${nested}); zip the folder's contents, not the folder`
      : 'no imsmanifest.xml, so Atomic Assessments would report "Unknown file format"');
  }
  if (!names.some((n) => /\.xml$/i.test(n) && !/(^|\/)imsmanifest\.xml$/i.test(n))) {
    problems.push("no question XML files besides the manifest");
  }
  let titles = [];
  try {
    titles = titlesFromEntries(entries);
  } catch (e) {
    problems.push(`could not read the quiz XML: ${e.message}`);
  }
  return { ok: problems.length === 0, problems, titles };
}
