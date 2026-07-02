#!/usr/bin/env node
// Two-step workflow to get notified the moment a countdown ends and "Book Now"
// appears, without handing over an event ID or losing manual control of the browser:
//
//   1. node src/scripts/watch-booking.mjs open [--base-url http://localhost:5173] [--cdp-port 9222]
//        Launches a real, visible browser (Playwright's bundled Chromium, in its
//        own isolated profile — won't touch or conflict with your regular Chrome)
//        with remote debugging enabled, and opens it on "/". Then exits — the
//        browser keeps running on its own. Navigate wherever you want, including
//        to the event's countdown page, at your own pace.
//
//   2. node src/scripts/watch-booking.mjs watch [--cdp-port 9222] [--text "book now"] [--no-click]
//        Connects to that already-open browser and starts watching whichever tab
//        you're currently on for the countdown + "Book Now" appearing. Fires a
//        desktop notification + terminal bell the instant it shows up, then
//        glides the mouse there along a curved, human-like path and clicks it.
//        Pass --no-click to just notify without touching the mouse.
//
// Detection is by rendered text, not tag name (works whether "Book Now" ends up
// being a <button>, a styled <div>/<span>, or anything else), anchored to the
// *whole* element text (so passing prose that merely mentions the phrase can't
// false-positive), and additionally requires the element to look interactive
// (real button/link, an ARIA role, or a pointer cursor).

import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import notifier from "node-notifier";

function parseArgs(argv) {
  const [mode, ...rest] = argv;
  const opts = {
    baseUrl: process.env.CLIENT_URL || "http://localhost:5173",
    cdpPort: 9222,
    text: "book now",
    click: true,
  };
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--base-url") opts.baseUrl = rest[++i];
    else if (rest[i] === "--cdp-port") opts.cdpPort = Number(rest[++i]);
    else if (rest[i] === "--text") opts.text = rest[++i];
    else if (rest[i] === "--no-click") opts.click = false;
  }
  return { mode, opts };
}

function cubicBezier(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return {
    x: mt ** 3 * p0.x + 3 * mt ** 2 * t * p1.x + 3 * mt * t ** 2 * p2.x + t ** 3 * p3.x,
    y: mt ** 3 * p0.y + 3 * mt ** 2 * t * p1.y + 3 * mt * t ** 2 * p2.y + t ** 3 * p3.y,
  };
}

// Glides the (virtual) mouse from `from` to `to` along a curved, eased path with
// small jitter and variable timing, instead of teleporting straight there —
// meant to look like an actual human moved the mouse, not a script.
async function humanMouseMove(page, from, to) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(20, Math.min(60, Math.round(dist / 8)));
  const bow = (Math.random() - 0.5) * Math.max(60, dist * 0.25);
  const ctrl1 = { x: from.x + (to.x - from.x) * 0.33 + bow, y: from.y + (to.y - from.y) * 0.33 - bow };
  const ctrl2 = { x: from.x + (to.x - from.x) * 0.66 - bow, y: from.y + (to.y - from.y) * 0.66 + bow };

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; // ease-in-out
    const { x, y } = cubicBezier(from, ctrl1, ctrl2, to, eased);
    await page.mouse.move(x + (Math.random() - 0.5) * 1.5, y + (Math.random() - 0.5) * 1.5);
    await page.waitForTimeout(4 + Math.random() * 10);
  }
  await page.mouse.move(to.x, to.y);
}

function usageAndExit() {
  console.error(
    "Usage:\n" +
      "  node src/scripts/watch-booking.mjs open [--base-url http://localhost:5173] [--cdp-port 9222]\n" +
      '  node src/scripts/watch-booking.mjs watch [--cdp-port 9222] [--text "book now"]'
  );
  process.exit(1);
}

const { mode, opts } = parseArgs(process.argv.slice(2));

if (mode === "open") {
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
  console.log(`Browser opened at ${opts.baseUrl} (isolated profile, debugging port ${opts.cdpPort}).`);
  console.log("Navigate wherever you want — including to the event's countdown page.");
  console.log("When you're ready, run:\n  node src/scripts/watch-booking.mjs watch");
  process.exit(0);
}

if (mode !== "watch") usageAndExit();

let browser;
try {
  browser = await chromium.connectOverCDP(`http://localhost:${opts.cdpPort}`);
} catch {
  console.error(
    `Couldn't connect to a browser on port ${opts.cdpPort}. Run "node src/scripts/watch-booking.mjs open" first.`
  );
  process.exit(1);
}

const openPages = browser.contexts().flatMap((ctx) => ctx.pages());
if (openPages.length === 0) {
  console.error("No open tabs found in that browser.");
  process.exit(1);
}
if (openPages.length > 1) {
  console.log("Multiple tabs are open:");
  openPages.forEach((p, i) => console.log(`  [${i}] ${p.url()}`));
}
const page = openPages[openPages.length - 1];
console.log(`Watching your current tab: ${page.url()}`);

const countdownLocator = page.locator("p", { hasText: /^\d{2}:\d{2}$/ }).first();
let lastLogged = "";
const pollHandle = setInterval(async () => {
  const text = await countdownLocator.textContent().catch(() => null);
  if (text && text !== lastLogged) {
    lastLogged = text;
    process.stdout.write(`\rCountdown: ${text}   `);
  }
}, 1000);

const escaped = opts.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const source = `^${escaped}$`;

let targetHandle;
try {
  const jsHandle = await page.waitForFunction(
    ({ source, flags }) => {
      const re = new RegExp(source, flags);
      const normalize = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();
      const looksInteractive = (el) => {
        if (el.tagName === "BUTTON" || el.tagName === "A") return true;
        const role = el.getAttribute("role");
        if (role === "button" || role === "link") return true;
        return getComputedStyle(el).cursor === "pointer";
      };
      const isVisible = (el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return false;
        const style = getComputedStyle(el);
        return style.visibility !== "hidden" && style.display !== "none";
      };

      for (const el of document.querySelectorAll("body *")) {
        if (!re.test(normalize(el))) continue;
        // Only the innermost matching element counts — skip ancestors that
        // merely contain the phrase because a descendant does.
        const childCarriesIt = [...el.children].some((child) => re.test(normalize(child)));
        if (!childCarriesIt && isVisible(el) && looksInteractive(el)) return el;
      }
      return null;
    },
    { source, flags: "i" },
    { timeout: 0, polling: "raf" }
  );
  targetHandle = jsHandle.asElement();
} finally {
  clearInterval(pollHandle);
}

console.log("\nBook Now is live!");
process.stdout.write("\x07");

notifier.notify({
  title: "Ticket booking is OPEN!",
  message: opts.click ? "Clicking Book Now for you now..." : "The countdown ended — Book Now is live. Go!",
  sound: true,
  wait: false,
});

if (opts.click && targetHandle) {
  const box = await targetHandle.boundingBox();
  if (box) {
    // Aim at a random point inside the button, not its exact center — real
    // clicks aren't pixel-perfect.
    const target = {
      x: box.x + box.width * (0.35 + Math.random() * 0.3),
      y: box.y + box.height * (0.35 + Math.random() * 0.3),
    };
    console.log(`Moving mouse to Book Now (${Math.round(target.x)}, ${Math.round(target.y)})...`);
    await humanMouseMove(page, { x: 0, y: 0 }, target);
    await page.waitForTimeout(80 + Math.random() * 120);
    await page.mouse.down();
    await page.waitForTimeout(40 + Math.random() * 60);
    await page.mouse.up();
    console.log("Clicked Book Now.");
  }
}

// CDP-attached browser: close() only disconnects, it does not close your real browser.
await browser.close();
