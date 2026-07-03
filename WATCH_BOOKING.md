# Booking Watcher (`watch-booking.mjs`)

A standalone Playwright-based dev tool that watches an event's page in a real browser and tells you — via desktop notification, terminal bell, and (optionally) an automatic human-like click — the instant a waiting-room countdown ends and "Book Now" appears.

It lives at `server/src/scripts/watch-booking.mjs` and is completely separate from the running app: it doesn't import any server code and isn't part of the build. It's a script you run from a terminal while the app (`npm run dev` from the repo root) is up.

## Why it exists

The ticketing platform's waiting-room countdown can run for anywhere from a few seconds (demo) to much longer (a more realistic simulation). Rather than babysitting a browser tab, this tool watches it for you and reacts the moment the state actually changes — using the browser's own DOM-change notifications, not a dumb timer.

The same tooling works against **external ticketing sites** when you connect to your real Chrome (logged-in sessions, extensions, natural fingerprint).

## Prerequisites

- `playwright` and `node-notifier` are already installed as dev dependencies of the `server` workspace. If you ever need to reinstall:
  ```bash
  npm install
  npx playwright install chromium
  ```
- For the local demo: app dev servers running (`npm run dev`) — client on `http://localhost:5173`, server on `http://localhost:4000`.
- For external sites: Google Chrome installed, started with remote debugging enabled (see below).

## Quick start (local demo)

```bash
cd server
node src/scripts/watch-booking.mjs open
# navigate to your event's countdown page in the browser
node src/scripts/watch-booking.mjs watch --url-match localhost:5173
```

## Connecting to your real Chrome

Chrome only exposes the Chrome DevTools Protocol (CDP) if it was **started with a debugging port**. There is no way to attach to a Chrome instance that was launched without this flag.

### Option A — Start Chrome yourself (recommended for external sites)

Create a shortcut or run once in PowerShell:

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
```

Browse normally — log into Ticketmaster, open event tabs, etc. Then connect the watcher:

```bash
node src/scripts/watch-booking.mjs list-tabs --cdp-url http://127.0.0.1:9222
node src/scripts/watch-booking.mjs watch --cdp-url http://127.0.0.1:9222 --url-match ticketmaster --text "find tickets"
```

**Note:** If Chrome is already running without the debug flag, close all Chrome windows first, then relaunch with the flag above. Alternatively use `open-chrome --profile isolated` for a separate profile.

### Option B — Helper launcher

```bash
node src/scripts/watch-booking.mjs open-chrome --cdp-port 9222
node src/scripts/watch-booking.mjs watch --cdp-port 9222
```

- `--profile default` (default): uses your normal Chrome profile — logins and extensions available. Chrome must not already be running without the debug flag.
- `--profile isolated`: separate temp profile, like Playwright's bundled Chromium but using system Chrome.

### Option C — Isolated Playwright Chromium (local demo only)

```bash
node src/scripts/watch-booking.mjs open
node src/scripts/watch-booking.mjs watch
```

Uses Playwright's bundled Chromium in its own temp profile — won't touch your daily Chrome.

## CLI reference

```
node src/scripts/watch-booking.mjs open [--base-url <url>] [--cdp-port <port>]
node src/scripts/watch-booking.mjs open-chrome [--cdp-port <port>] [--url <url>] [--profile default|isolated]
node src/scripts/watch-booking.mjs list-tabs [--cdp-url <url>] [--cdp-port <port>]
node src/scripts/watch-booking.mjs watch [options]
```

| Flag | Applies to | Default | Meaning |
|---|---|---|---|
| `--base-url` | `open`, `open-chrome` | `http://localhost:5173` | Starting URL for the launched browser. |
| `--cdp-port` | all | `9222` | CDP port shorthand for `http://127.0.0.1:<port>`. |
| `--cdp-url` | `list-tabs`, `watch` | `http://127.0.0.1:9222` | Full CDP endpoint when connecting to your Chrome. |
| `--url` | `open-chrome` | — | URL to open on launch. |
| `--profile` | `open-chrome` | `default` | `default` = your Chrome profile; `isolated` = temp profile. |
| `--tab-index` | `watch` | — | Watch tab at index `n` (see `list-tabs`). |
| `--url-match` | `watch` | — | Pick first tab whose URL contains substring. |
| `--all-tabs` | `watch` | off | Watch every tab in parallel; first match wins. |
| `--text` | `watch` | `"book now"` | Exact phrase to wait for (case-insensitive). |
| `--no-click` | `watch` | click enabled | Notify only; skip mouse movement and click. |
| `--idle-move` | `watch` | off | Random micro-movements every 8–20s while waiting. |
| `--no-stealth` | `watch` | stealth on | Skip anti-detection init scripts. |

## Multi-tab and multi-window workflows

List all open tabs:

```bash
node src/scripts/watch-booking.mjs list-tabs
```

Watch a specific tab:

```bash
node src/scripts/watch-booking.mjs watch --tab-index 0
node src/scripts/watch-booking.mjs watch --url-match localhost:5173/events
```

Watch all tabs (race — first to show target wins):

```bash
node src/scripts/watch-booking.mjs watch --all-tabs
```

Run two watchers on two separate Chrome instances:

```bash
# Terminal 1
node src/scripts/watch-booking.mjs open-chrome --cdp-port 9222
node src/scripts/watch-booking.mjs watch --cdp-port 9222 --url-match event-a

# Terminal 2
node src/scripts/watch-booking.mjs open-chrome --cdp-port 9223 --profile isolated
node src/scripts/watch-booking.mjs watch --cdp-port 9223 --url-match event-b
```

When multiple tabs are open and no `--tab-index` or `--url-match` is given, the watcher lists all tabs and defaults to the **last** tab, with a warning to pick explicitly.

## Countdown display

While waiting on the local demo, the terminal shows a live-updating line like:

```
Countdown: 00:07
```

This is read from whichever `<p>` element's text matches `MM:SS` (the app's `Countdown` component), polled once a second for display only. External sites may not have this — the watcher still works via target text detection.

## Detection logic

Before considering the target found, **all** of the following must hold:

1. **Match by rendered text, not tag name** — walks every element and tests its own text, regardless of tag (`<button>`, `<div>`, etc.).
2. **Exact match, anchored to the whole element** — `^phrase$` after normalization, so prose mentioning the phrase in passing won't false-positive.
3. **Element looks interactive** — real `<button>`/`<a>`, `role="button"`/`role="link"`, or `cursor: pointer`.
4. **Innermost matching element only** — parent wrappers around a matching child are skipped.

Mechanically this runs in `page.waitForFunction(..., { timeout: 0, polling: "raf" })` — no timeout, RAF polling.

Example for the queue page Proceed button:

```bash
node src/scripts/watch-booking.mjs watch --text "proceed"
```

## Human-like mouse movement

Implemented in `server/src/scripts/lib/human-mouse.mjs`:

- **Position tracking** — remembers last mouse position per tab; starts from viewport center or last known position, not `(0, 0)`.
- **Cubic Bézier paths** with randomized bow, ease-in-out timing, jitter, and Fitts-like step count scaled to distance.
- **Overshoot + correction** — 85% of moves overshoot 5–15px past target, pause, then correct (common human pattern).
- **Pre-click hover drift** — 100–300ms micro-movements near the target before mousedown.
- **Scroll into view** — if the element is off-screen, smooth-scrolls it into view before clicking.
- **Hesitation** — ~4% chance of a small extra move before clicking.
- **Press/hold/release** — `mouse.down()` → 40–100ms → `mouse.up()`, not instant `.click()`.
- **Idle movement** (`--idle-move`) — occasional random moves while waiting so the session looks active.

Caveat: this is CDP synthetic input. Page JavaScript sees genuine mouse events, but your OS cursor does not move on screen.

## Anti-bot / stealth

On connect (unless `--no-stealth`), init scripts patch common automation signals:

- `navigator.webdriver` → `undefined`
- `window.chrome.runtime` present
- Empty `navigator.plugins` / `navigator.languages` patched

**Best practices for external sites:**

- Use real Chrome with your logged-in profile (`open-chrome` or manual launch with debug port).
- Do not run headless.
- Test with `--no-click` first on unfamiliar sites before enabling auto-click.
- Use `--idle-move` if the site has behavioral analysis.
- Match a normal viewport; don't resize mid-session.

**Limitations (honest):**

- CDP attach itself can be detected by advanced anti-bot systems — there is no perfect evasion.
- This tool does not solve CAPTCHAs, proxy rotation, or fingerprint farms.
- Stealth init scripts help on pages loaded after connect; already-loaded pages may need a refresh to pick them up fully.

## External site example

```bash
# 1. Start Chrome with debugging (close existing Chrome first if needed)
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222

# 2. Log in, navigate to event waiting room

# 3. Dry run — notify only
node src/scripts/watch-booking.mjs watch --cdp-url http://127.0.0.1:9222 --url-match ticketmaster --text "get tickets" --no-click

# 4. Full run with human click + idle movement
node src/scripts/watch-booking.mjs watch --cdp-url http://127.0.0.1:9222 --url-match ticketmaster --text "get tickets" --idle-move
```

Adjust `--text` to match the exact button label on the target site.

## Troubleshooting

- **"Couldn't connect to a browser at …"** — Chrome isn't running with `--remote-debugging-port`, or the port is wrong. Run `open`, `open-chrome`, or start Chrome manually with the flag.
- **CORS / "Failed to fetch" (local demo)** — server `CLIENT_ORIGIN` must match the Vite port. Update `server/.env` and `--base-url` if Vite fell back to 5174.
- **Wrong tab picked** — run `list-tabs`, then use `--tab-index` or `--url-match`.
- **Chrome already running without debug flag** — close all Chrome windows, relaunch with the flag, or use `--profile isolated`.
- **Stealth not applied on current page** — refresh the tab after starting `watch`, or navigate to the target page after the watcher connects.

## Module layout

```
server/src/scripts/
  watch-booking.mjs          CLI entrypoint
  lib/
    browser-connect.mjs      CDP connect, tab listing, Chrome launchers
    human-mouse.mjs          Bézier paths, overshoot, idle movement, click
    stealth.mjs              Anti-detection init scripts
    detect-target.mjs        Text-based target detection + countdown display
```

## Design decisions

- **Two (or more) commands instead of one** — you keep full manual control of the browser until you run `watch`.
- **Real Chrome via CDP** — best fingerprint for external sites; your logins and extensions carry over.
- **Isolated Playwright Chromium** — still available for quick local demo without touching daily Chrome.
- **Text-based, exact-match, interactivity-checked detection** — each requirement closes a specific false-positive failure mode found during development.
