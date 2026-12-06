// core/browser/launch.js
// Browser launch options shared by every UI tool.
//
// By default the tools drive the Google Chrome that is already installed, so
// Playwright never needs to download a browser (work laptops usually block it).
//   browser.channel  "chrome" (default), "msedge", or "chromium" for
//                    Playwright's own download (`npx playwright install chromium`)
//   CHROME_PATH      environment variable: path to a browser executable; wins
import { chromium } from "playwright";

export const DEFAULT_CHANNEL = "chrome";

/** Which browser will be used, in words, for messages. */
export function browserLabel(cfg = {}) {
  if (process.env.CHROME_PATH) return `CHROME_PATH (${process.env.CHROME_PATH})`;
  const ch = cfg.browser?.channel || DEFAULT_CHANNEL;
  return { chrome: "installed Google Chrome", msedge: "installed Microsoft Edge", chromium: "Playwright's own Chromium" }[ch] || ch;
}

export function launchOptions(cfg = {}, overrides = {}) {
  const b = cfg.browser || {};
  const opts = {
    headless: b.headless ?? true,
    slowMo: b.slowMoMs || 0,
    ...overrides,
  };
  const channel = b.channel || DEFAULT_CHANNEL;
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  else if (channel !== "chromium") opts.channel = channel;
  return opts;
}

export function launchBrowser(cfg, overrides) {
  return chromium.launch(launchOptions(cfg, overrides));
}
