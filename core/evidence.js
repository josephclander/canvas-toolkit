// core/evidence.js
// Numbered, labelled screenshots for QA evidence and ticket attachments.
import path from "node:path";

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export async function screenshot(page, { dir, index, label, prefix, fullPage = false }) {
  const name = [String(index).padStart(2, "0"), prefix && slug(prefix), slug(label)].filter(Boolean).join("-") + ".png";
  const file = path.join(dir, name);
  await page.screenshot({ path: file, fullPage });
  return { label, file, url: page.url(), takenAt: new Date().toISOString() };
}
