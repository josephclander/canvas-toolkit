// apps/atomic-upload/csv.js
// Small CSV reader: header row, commas, optional double quotes, # comments.
import fs from "node:fs";

export function parseCsv(text) {
  const split = (line) => {
    const out = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"' && q && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = !q;
      else if (c === "," && !q) { out.push(cur.trim()); cur = ""; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  };
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() && !l.trimStart().startsWith("#"));
  if (!lines.length) return [];
  const header = split(lines.shift());
  return lines.map((l) => Object.fromEntries(split(l).map((v, i) => [header[i], v])));
}

export const readCsv = (file) => parseCsv(fs.readFileSync(file, "utf8"));

export function toCsv(header, rows) {
  const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  return [header.join(","), ...rows.map((r) => header.map((h) => q(r[h])).join(","))].join("\n") + "\n";
}
