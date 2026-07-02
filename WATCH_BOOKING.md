# Booking Watcher (`watch-booking.mjs`)

A standalone Playwright-based dev tool that watches an event's page in a real browser and tells you — via desktop notification, terminal bell, and (optionally) an automatic human-like click — the instant a waiting-room countdown ends and "Book Now" appears.

It lives at `server/src/scripts/watch-booking.mjs` and is completely separate from the running app: it doesn't import any server code and isn't part of the build. It's a script you run from a terminal while the app (`npm run dev` from the repo root) is up.

## Why it exists

The ticketing platform's waiting-room countdown can run for anywhere from a few seconds (demo) to much longer (a more realistic simulation). Rather than babysitting a browser tab, this tool watches it for you and reacts the moment the state actually changes — using the browser's own DOM-change notifications, not a dumb timer.

## Prerequisites

- `playwright` and `node-notifier` are already installed as dev dependencies of the `server` workspace (added when this tool was built). If you ever need to reinstall:
  ```bash
  npm install
  npx playwright install chromium
  ```
- The app's dev servers running (`npm run dev` from the repo root) — client on `http://localhost:5173`, server on `http://localhost:4000` by default.

## The two-command workflow

The tool is deliberately split into two independent commands so you keep full manual control of the browser, and nothing starts watching until you explicitly say so.

### 1. `open` — launch a browser you drive yourself

```bash
cd server
node src/scripts/watch-booking.mjs open
```

- Launches Playwright's bundled Chromium in its **own isolated profile** (a folder under your OS temp directory), with Chrome's remote debugging port enabled (`9222` by default).
- Using an isolated profile means it never conflicts with, or needs you to close, your regular Chrome/Edge — there's no "fully quit your browser and relaunch it with a flag" step.
- Opens on `/` (the events list) — it does **not** jump straight to any event page.
- The command then **exits immediately** (exit code 0). The browser process is spawned detached (`child_process.spawn(..., { detached: true }); child.unref()`), so it keeps running completely independent of the Node process that launched it — closing the terminal, or even the whole `open` invocation finishing, doesn't touch the browser.
- From here, navigate freely: browse the events list, open the event you care about, check other tabs, whatever — at your own pace, with no script watching anything yet.

### 2. `watch` — start looking, only when you say so

```bash
node src/scripts/watch-booking.mjs watch
```

- Connects to the already-open browser via the **Chrome DevTools Protocol** (`chromium.connectOverCDP`) on the same port `open` used.
- Looks at all open tabs across all contexts. If there's more than one, it lists them and picks the most recently opened; if there's only one (the common case), that's the one it uses. It prints which URL it's watching so you can double check.
- From that moment on it:
  1. Logs the live countdown to your terminal (see [Countdown display](#countdown-display) below).
  2. Waits — with no timeout — for something that reads exactly "Book Now" to appear and look clickable (see [Detection logic](#detection-logic)).
  3. Fires a desktop notification (via `node-notifier`) and a terminal bell (`\x07`) the instant it appears.
  4. Unless `--no-click` was passed, glides the mouse there along a human-like curved path and clicks it (see [Human-like mouse movement](#human-like-mouse-movement)).
  5. Disconnects. (`browser.close()` on a CDP-attached browser only disconnects Playwright — it does **not** close your actual browser window, which stays open however you left it.)

Nothing in step 2's detection loop runs until you invoke `watch` — the browser sitting there after `open` is completely inert as far as Playwright is concerned, for as long as you want.

## Countdown display

While waiting, the terminal shows a live-updating line like:

```
Countdown: 00:07
```

This is read from whichever `<p>` element's text matches `MM:SS` (the app's `Countdown` component, `client/src/components/Countdown.tsx`), polled once a second purely for a human-readable display. This part is *not* how "Book Now" itself is detected — see below.

## Detection logic

The core requirement — "tell me when Book Now appears" — went through a few iterations to close real edge cases, and the final version requires **all three** of the following before it considers the target found:

1. **Match by rendered text, not tag name.**
   Originally this used `button:has-text("Book Now")`, which would silently fail to detect a redesign where "Book Now" becomes a `<div>`, `<span>`, or anything else — a real possibility since nothing forces a clickable control to literally be a `<button>` element. The fix walks every element in `document.querySelectorAll("body *")` and tests its **own** text content against the target phrase, regardless of tag. *(Verified by literally swapping the app's real `<button>` for a plain `<div onClick=...>` with no button semantics at all and confirming detection still fired.)*

2. **Exact match, anchored to the whole element, not a substring.**
   A naive substring search (`/book now/i` anywhere on the page) has a false-positive problem: if an event's description ever contains flavor text like *"Book Now before it's too late!"*, that substring match would fire the instant the page loads — long before booking actually opens. The fix anchors the pattern (`^...$`, after escaping regex metacharacters) so it only matches an element whose **entire** normalized text equals the phrase exactly. Prose mentioning the phrase in passing essentially never has that. *(Verified with a live test: the phrase was placed in both the event description and an extra decoy paragraph, both visible for the whole waiting-room duration, and the watcher stayed silent throughout — only firing once the real control rendered.)*

3. **The matched element has to look interactive.**
   Belt-and-suspenders against a coincidental heading or label that happens to say exactly "Book Now" but isn't clickable: the element must be a real `<button>`/`<a>`, have `role="button"`/`role="link"`, or have a computed `cursor: pointer` style.

4. **Only the innermost matching element counts.**
   If a parent and a child both satisfy the text match, only the child (the one that doesn't have a descendant also matching) is treated as the target — otherwise a wrapping `<div>` around a `<button>Book Now</button>` would also match and potentially get clicked instead of the actual button.

Mechanically, this all runs inside a single `page.waitForFunction(...)` call with `{ timeout: 0, polling: "raf" }` — Playwright re-evaluates the predicate roughly once per animation frame (via `requestAnimationFrame` inside the browser), which is Playwright's own recommended lightweight polling strategy, not a manual `setInterval` from the Node side. `timeout: 0` means it will wait indefinitely — a waiting room could run for seconds or hours and the script doesn't care.

The phrase to search for defaults to `"book now"` but is configurable:

```bash
node src/scripts/watch-booking.mjs watch --text "proceed"
```

(useful if you want to watch for the ticket-lock `Proceed` button instead, for example).

## Human-like mouse movement

When a click is due (default behavior, disable with `--no-click`), the tool doesn't teleport the mouse to the button and fire an instant synthetic click. Instead (`humanMouseMove()` in the script):

- It traces a **cubic Bézier curve** from the current pointer position to the target, with a randomized "bow" offset on the two control points so the path curves rather than going in a straight line.
- The curve is walked in 20–60 steps (scaled to distance), using an **ease-in-out** timing function, so movement accelerates away from the start and decelerates into the target rather than moving at constant velocity.
- Each step gets a small random jitter (±0.75px) and a small random delay (4–14ms), so the path isn't perfectly smooth or perfectly timed.
- The landing point is a **random point inside the button's bounding box** (roughly its middle third), not the exact geometric center — real clicks aren't pixel-perfect.
- The click itself is `mouse.down()` → a short random pause (40–100ms) → `mouse.up()`, rather than a single instant `.click()` call, so there's realistic press-hold-release timing too.

This was verified to actually work, not just look plausible: after the mouse movement and click, the browser's URL was confirmed to change to `.../queue` — i.e. the real React `onClick` handler fired, not just a cosmetic mouse animation.

Caveat: this is synthetic input dispatched to the page via CDP. The web page's JavaScript sees genuine `mousemove`/`mousedown`/`mouseup` events and can't tell the difference from a real user, but your OS-level cursor on screen never actually moves — this doesn't animate your physical mouse pointer.

## Full CLI reference

```
node src/scripts/watch-booking.mjs open [--base-url <url>] [--cdp-port <port>]
node src/scripts/watch-booking.mjs watch [--cdp-port <port>] [--text "<phrase>"] [--no-click]
```

| Flag | Applies to | Default | Meaning |
|---|---|---|---|
| `--base-url` | `open` | `http://localhost:5173` (or `$CLIENT_URL`) | Where the launched browser starts. |
| `--cdp-port` | both | `9222` | The Chrome DevTools Protocol port used to hand the browser off between the two commands. Change this if you want to run more than one `open`/`watch` pair concurrently (e.g. watching two events side by side) — just use a different port for each pair. |
| `--text` | `watch` | `"book now"` | The exact phrase to wait for (case-insensitive). |
| `--no-click` | `watch` | click enabled | Skip the mouse-movement-and-click step; still notifies and stops there. |

## Troubleshooting

- **"Couldn't connect to a browser on port 9222"** — you ran `watch` without running `open` first (or the browser from `open` was closed). Run `open` again.
- **CORS / "Failed to fetch" in the browser** — the server only allows the origin configured in `server/.env` (`CLIENT_ORIGIN`, default `http://localhost:5173`). If Vite had to fall back to a different port (5174, etc.) because 5173 was already taken by something else, the app will fail to load data. Free up port 5173, or update `CLIENT_ORIGIN` and `--base-url` to match.
- **Multiple tabs open, wrong one picked** — `watch` picks the most recently opened tab when there's more than one; it prints the full list of open tabs and which one it picked, so you can tell immediately if it guessed wrong. Close the extra tabs and rerun `watch` if needed.
- **Running more than one watcher at once** — give each `open`/`watch` pair its own `--cdp-port` so they don't collide over the same debugging port.

## Design decisions (why it works this way)

These came out of an iterative back-and-forth while building the tool — recorded here so the reasoning doesn't get lost:

- **Two separate commands instead of one that navigates for you.** An earlier version had a single command that launched the browser, drove it straight to the event page, and (optionally) prompted "press Enter when ready" inside the same process. That still meant the script picked the destination URL. Splitting into `open` (dumb launcher, exits immediately) and `watch` (connects later, uses whatever tab is currently showing) means the browser is genuinely just a normal browser in between — you can navigate anywhere, for as long as you want, with zero script involvement until you run `watch`.
- **Isolated profile instead of your real Chrome.** Attaching to your actual daily-driver Chrome via CDP requires fully closing every Chrome window first (the debugging flag only applies at launch) and relaunching with the flag — annoying, and briefly interrupts your normal browsing. Spawning Playwright's bundled Chromium with its own profile directory sidesteps all of that.
- **Text-based, exact-match, interactivity-checked detection** — see [Detection logic](#detection-logic) above. Each of the three requirements closes a specific failure mode that was found and fixed during development (wrong tag type, false positive from prose, false positive from non-interactive elements with matching text).
