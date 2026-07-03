import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const DEFAULT_CDP_URL = "http://127.0.0.1:9222";

/**
 * @param {number} cdpPort
 */
export function cdpPortToUrl(cdpPort) {
  return `http://127.0.0.1:${cdpPort}`;
}

/**
 * @param {string} cdpUrl
 */
export function normalizeCdpUrl(cdpUrl) {
  return cdpUrl.replace(/\/$/, "");
}

/**
 * @param {{ cdpUrl?: string, cdpPort?: number }} opts
 */
export function resolveCdpUrl(opts) {
  if (opts.cdpUrl) return normalizeCdpUrl(opts.cdpUrl);
  if (opts.cdpPort) return cdpPortToUrl(opts.cdpPort);
  return DEFAULT_CDP_URL;
}

/**
 * @param {import('playwright').Browser} browser
 */
export function getAllPages(browser) {
  return browser.contexts().flatMap((ctx) => ctx.pages());
}

/**
 * @param {import('playwright').Page[]} pages
 */
export function formatTabList(pages) {
  return pages.map((page, index) => ({
    index,
    url: page.url(),
    title: page.url(),
  }));
}

/**
 * @param {import('playwright').Page[]} pages
 */
export function printTabList(pages) {
  if (pages.length === 0) {
    console.log("No open tabs found.");
    return;
  }

  console.log(`Open tabs (${pages.length}):`);
  pages.forEach((page, index) => {
    console.log(`  [${index}] ${page.url()}`);
  });
}

/**
 * @param {import('playwright').Page[]} pages
 * @param {{ tabIndex?: number, urlMatch?: string, allTabs?: boolean }} selection
 * @returns {import('playwright').Page[]}
 */
export function resolveTargetPages(pages, selection) {
  if (pages.length === 0) {
    throw new Error("No open tabs found in that browser.");
  }

  if (selection.allTabs) {
    printTabList(pages);
    console.log(`Watching all ${pages.length} tab(s) — first match wins.`);
    return pages;
  }

  printTabList(pages);

  if (selection.tabIndex !== undefined) {
    const page = pages[selection.tabIndex];
    if (!page) {
      throw new Error(`Tab index ${selection.tabIndex} is out of range (0–${pages.length - 1}).`);
    }
    console.log(`Selected tab [${selection.tabIndex}]: ${page.url()}`);
    return [page];
  }

  if (selection.urlMatch) {
    const match = pages.filter((page) => page.url().includes(selection.urlMatch));
    if (match.length === 0) {
      throw new Error(`No tab URL contains "${selection.urlMatch}".`);
    }
    if (match.length > 1) {
      console.warn(`Multiple tabs match "${selection.urlMatch}" — using the first:`);
      match.forEach((page, i) => console.warn(`  [${i}] ${page.url()}`));
    }
    console.log(`Selected tab by URL match: ${match[0].url()}`);
    return [match[0]];
  }

  if (pages.length === 1) {
    console.log(`Watching tab [0]: ${pages[0].url()}`);
    return [pages];
  }

  const last = pages[pages.length - 1];
  console.warn(
    `Multiple tabs open with no --tab-index or --url-match — defaulting to last tab [${pages.length - 1}]: ${last.url()}`
  );
  console.warn("Use --tab-index or --url-match to pick explicitly.");
  return [last];
}

/**
 * @param {string} cdpUrl
 */
export async function connectBrowser(cdpUrl) {
  try {
    return await chromium.connectOverCDP(normalizeCdpUrl(cdpUrl));
  } catch {
    throw new Error(
      `Couldn't connect to a browser at ${cdpUrl}. ` +
        "Start Chrome with --remote-debugging-port, run open/open-chrome, then retry."
    );
  }
}

/**
 * @param {{ cdpPort: number, baseUrl: string }} opts
 */
export function launchPlaywrightChromium(opts) {
  const userDataDir = path.join(os.tmpdir(), "watch-booking-browser-profile");
  const child = spawn(
    chromium.executablePath(),
    [
      `--remote-debugging-port=${opts.cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      opts.baseUrl,
    ],
    { detached: true, stdio: "ignore" }
  );
  child.unref();
  return userDataDir;
}

/**
 * Resolve system Chrome executable path (Windows-first).
 */
export function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    path.join(os.homedir(), "AppData", "Local", "Google", "Chrome", "Application", "chrome.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  throw new Error(
    "Could not find Google Chrome. Install Chrome or set CHROME_PATH to chrome.exe."
  );
}

/**
 * @param {{ cdpPort: number, url?: string, profile?: string }} opts
 */
export function launchSystemChrome(opts) {
  const chromePath = findChromeExecutable();
  const args = [
    `--remote-debugging-port=${opts.cdpPort}`,
    "--no-first-run",
    "--no-default-browser-check",
  ];

  if (opts.profile === "isolated") {
    const userDataDir = path.join(os.tmpdir(), "watch-booking-chrome-profile");
    args.push(`--user-data-dir=${userDataDir}`);
  }

  if (opts.url) args.push(opts.url);

  const child = spawn(chromePath, args, { detached: true, stdio: "ignore" });
  child.unref();
  return chromePath;
}
