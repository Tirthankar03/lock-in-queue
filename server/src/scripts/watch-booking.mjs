#!/usr/bin/env node
// Booking watcher CLI — connect to Chrome via CDP, watch tab(s) for a target
// phrase, notify, and optionally click with human-like mouse movement.
//
//   open         — launch Playwright bundled Chromium (isolated profile)
//   open-chrome  — launch system Google Chrome with CDP enabled
//   list-tabs    — list open tabs on a CDP-connected browser
//   watch        — watch tab(s) for target text and react

import notifier from "node-notifier";
import {
  connectBrowser,
  getAllPages,
  launchPlaywrightChromium,
  launchSystemChrome,
  printTabList,
  resolveCdpUrl,
  resolveTargetPages,
} from "./lib/browser-connect.mjs";
import { startCountdownDisplay, waitForTargetElement } from "./lib/detect-target.mjs";
import { humanClickElement, MOUSE_TRACKER_INIT_SCRIPT, startIdleMovement } from "./lib/human-mouse.mjs";
import { applyStealth } from "./lib/stealth.mjs";

function parseArgs(argv) {
  const [mode, ...rest] = argv;
  const opts = {
    baseUrl: process.env.CLIENT_URL || "http://localhost:5173",
    cdpPort: 9222,
    cdpUrl: undefined,
    text: "book now",
    click: true,
    tabIndex: undefined,
    urlMatch: undefined,
    allTabs: false,
    idleMove: false,
    stealth: true,
    profile: "default",
    url: undefined,
  };

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--base-url") opts.baseUrl = rest[++i];
    else if (arg === "--cdp-port") opts.cdpPort = Number(rest[++i]);
    else if (arg === "--cdp-url") opts.cdpUrl = rest[++i];
    else if (arg === "--text") opts.text = rest[++i];
    else if (arg === "--tab-index") opts.tabIndex = Number(rest[++i]);
    else if (arg === "--url-match") opts.urlMatch = rest[++i];
    else if (arg === "--url") opts.url = rest[++i];
    else if (arg === "--profile") opts.profile = rest[++i];
    else if (arg === "--no-click") opts.click = false;
    else if (arg === "--all-tabs") opts.allTabs = true;
    else if (arg === "--idle-move") opts.idleMove = true;
    else if (arg === "--no-stealth") opts.stealth = false;
  }

  return { mode, opts };
}

function usageAndExit() {
  console.error(
    "Usage:\n" +
      "  node src/scripts/watch-booking.mjs open [--base-url <url>] [--cdp-port <port>]\n" +
      "  node src/scripts/watch-booking.mjs open-chrome [--cdp-port <port>] [--url <url>] [--profile default|isolated]\n" +
      "  node src/scripts/watch-booking.mjs list-tabs [--cdp-url <url>] [--cdp-port <port>]\n" +
      "  node src/scripts/watch-booking.mjs watch [options]\n" +
      "\n" +
      "Watch options:\n" +
      "  --cdp-url <url>       CDP endpoint (default http://127.0.0.1:9222)\n" +
      "  --cdp-port <port>     Shorthand for --cdp-url http://127.0.0.1:<port>\n" +
      "  --tab-index <n>       Tab to watch\n" +
      "  --url-match <str>     Pick tab whose URL contains substring\n" +
      "  --all-tabs            Watch all tabs; first match wins\n" +
      '  --text \"book now\"     Target phrase (exact match, case-insensitive)\n' +
      "  --no-click            Notify only, skip click\n" +
      "  --idle-move           Random micro-movements while waiting\n" +
      "  --no-stealth          Skip anti-detection init scripts"
  );
  process.exit(1);
}

/**
 * @param {import('playwright').Page} page
 * @param {string} text
 * @param {AbortSignal} signal
 */
async function watchPageForTarget(page, text, signal) {
  const element = await waitForTargetElement(page, text, signal);
  return { page, element };
}

/**
 * @param {import('playwright').Page[]} pages
 * @param {string} text
 */
async function watchPagesRace(pages, text) {
  const controller = new AbortController();

  return Promise.race(
    pages.map((page) =>
      watchPageForTarget(page, text, controller.signal)
        .then((result) => {
          controller.abort();
          return result;
        })
        .catch((err) => {
          if (err?.name === "AbortError") {
            return new Promise(() => {});
          }
          throw err;
        })
    )
  );
}

/**
 * @param {{ page: import('playwright').Page, element: import('playwright').ElementHandle, click: boolean, text: string }} params
 */
async function handleTargetFound({ page, element, click, text }) {
  console.log(`\n"${text}" is live on: ${page.url()}`);
  process.stdout.write("\x07");

  notifier.notify({
    title: "Ticket booking is OPEN!",
    message: click
      ? `Clicking "${text}" on ${page.url()}...`
      : `The countdown ended — "${text}" is live. Go!`,
    sound: true,
    wait: false,
  });

  if (click) {
    await humanClickElement(page, element, { label: text });
  }
}

/**
 * @param {ReturnType<typeof parseArgs>['opts']} opts
 */
async function runWatch(opts) {
  const cdpUrl = resolveCdpUrl(opts);
  const browser = await connectBrowser(cdpUrl);
  const allPages = getAllPages(browser);

  if (allPages.length === 0) {
    console.error("No open tabs found in that browser.");
    process.exit(1);
  }

  const targetPages = resolveTargetPages(allPages, {
    tabIndex: opts.tabIndex,
    urlMatch: opts.urlMatch,
    allTabs: opts.allTabs,
  });

  if (opts.stealth) {
    for (const context of browser.contexts()) {
      await applyStealth(context, getAllPages(browser), MOUSE_TRACKER_INIT_SCRIPT);
    }
  } else {
    for (const context of browser.contexts()) {
      await context.addInitScript(MOUSE_TRACKER_INIT_SCRIPT).catch(() => {});
      for (const page of context.pages()) {
        await page.addInitScript(MOUSE_TRACKER_INIT_SCRIPT).catch(() => {});
      }
    }
  }

  const countdownDisplays = targetPages.map((page) => startCountdownDisplay(page));
  const idleControllers = opts.idleMove
    ? targetPages.map((page) => startIdleMovement(page))
    : [];

  let result;
  try {
    if (targetPages.length === 1) {
      const element = await waitForTargetElement(targetPages[0], opts.text);
      result = { page: targetPages[0], element };
    } else {
      result = await watchPagesRace(targetPages, opts.text);
    }
  } finally {
    countdownDisplays.forEach((d) => d.stop());
    idleControllers.forEach((c) => c.stop());
  }

  await handleTargetFound({ ...result, click: opts.click, text: opts.text });
  await browser.close();
}

const { mode, opts } = parseArgs(process.argv.slice(2));

if (!mode) usageAndExit();

if (mode === "open") {
  launchPlaywrightChromium({ cdpPort: opts.cdpPort, baseUrl: opts.baseUrl });
  console.log(`Browser opened at ${opts.baseUrl} (isolated Playwright Chromium, port ${opts.cdpPort}).`);
  console.log("Navigate wherever you want — including to the event's countdown page.");
  console.log(`When ready:\n  node src/scripts/watch-booking.mjs watch --cdp-port ${opts.cdpPort}`);
  process.exit(0);
}

if (mode === "open-chrome") {
  const chromePath = launchSystemChrome({
    cdpPort: opts.cdpPort,
    url: opts.url ?? opts.baseUrl,
    profile: opts.profile,
  });
  console.log(`System Chrome launched (${chromePath}) on CDP port ${opts.cdpPort}.`);
  if (opts.profile === "default") {
    console.log("Using your default Chrome profile — logins and extensions are available.");
  } else {
    console.log("Using an isolated profile under your temp directory.");
  }
  console.log(`When ready:\n  node src/scripts/watch-booking.mjs watch --cdp-port ${opts.cdpPort}`);
  process.exit(0);
}

if (mode === "list-tabs") {
  const cdpUrl = resolveCdpUrl(opts);
  const browser = await connectBrowser(cdpUrl);
  printTabList(getAllPages(browser));
  await browser.close();
  process.exit(0);
}

if (mode === "watch") {
  try {
    await runWatch(opts);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      process.exit(1);
    }
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
  process.exit(0);
}

usageAndExit();
