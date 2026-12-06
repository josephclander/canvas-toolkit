// core/browser/launch.js
// Browser launch options shared by every UI tool.
//
// Work laptops often block Playwright's own browser download. Set
// browser.channel to "msedge" or "chrome" in toolkit.config.json to drive the
// browser that is already installed, or CHROME_PATH to point at an executable.
import { chromium } from "playwright";

export function launchOptions(cfg = {}, overrides = {}) {
  const b = cfg.browser || {};
  const opts = {
    headless: b.headless ?? true,
    slowMo: b.slowMoMs || 0,
    ...overrides,
  };
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  else if (b.channel) opts.channel = b.channel;
  return opts;
}

export function launchBrowser(cfg, overrides) {
  return chromium.launch(launchOptions(cfg, overrides));
}
