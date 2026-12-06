// core/evidence.js
// Numbered, labelled screenshots for QA evidence and ticket attachments.
//
// Optional:
//   banner: text stamped in a footer bar on the page itself, so the image
//           shows who/what/when/where even when it is pasted on its own
//   maskPasswords: black out every password field (default true)
import path from "node:path";

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export async function screenshot(page, { dir, index, label, prefix, fullPage = false, banner, maskPasswords = true }) {
  const name = [String(index).padStart(2, "0"), prefix && slug(prefix), slug(label)].filter(Boolean).join("-") + ".png";
  const file = path.join(dir, name);
  const takenAt = new Date().toISOString();
  if (banner) await addBanner(page, banner);
  try {
    await page.screenshot({ path: file, fullPage, mask: maskPasswords ? [page.locator("input[type=password]")] : [] });
  } finally {
    if (banner) await page.evaluate(() => document.getElementById("__toolkit_banner")?.remove()).catch(() => {});
  }
  return { label, file, url: page.url(), takenAt };
}

async function addBanner(page, text) {
  await page.evaluate((t) => {
    const b = document.createElement("div");
    b.id = "__toolkit_banner";
    b.textContent = t;
    Object.assign(b.style, {
      position: "fixed", left: "0", right: "0", bottom: "0", zIndex: "2147483647",
      background: "rgba(20,20,20,.88)", color: "#fff", font: "12px/1.4 system-ui, sans-serif",
      padding: "6px 10px", pointerEvents: "none",
    });
    document.body.appendChild(b);
  }, text);
}
