# Ticketing Queue Simulation MVP

A miniature simulation of a high-demand ticket sale (Ticketmaster/AXS/BookMyShow-style): synchronized waiting rooms, randomized fair queue assignment, live queue progression, and server-controlled ticket locking with expiry — all synced in real time over Socket.IO.

No authentication, payments, emails, or real seat selection — this is a demonstration of the underlying queueing mechanics only.

## Tech stack

- **Server**: Express, TypeScript, Prisma ORM, PostgreSQL (NeonDB), Socket.IO
- **Client**: Vite, React, TypeScript, Tailwind CSS, React Router, Socket.IO client

## Project structure

```
client/   React frontend
server/   Express + Prisma + Socket.IO backend
```

## Prerequisites

- Node.js 18+
- A PostgreSQL database (e.g. a free [NeonDB](https://neon.tech) instance)

## 1. Install dependencies

From the repository root (this uses npm workspaces to install both `client` and `server` in one pass):

```bash
npm install
```

## 2. Configure environment variables

Create `server/.env` (copy from `server/.env.example`):

```
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
```

`DATABASE_URL` is required — the server will refuse to start without it. Never commit real credentials.

Optionally create `client/.env` (copy from `client/.env.example`) if the API isn't running on the default `http://localhost:4000`:

```
VITE_API_URL=http://localhost:4000
VITE_SOCKET_URL=http://localhost:4000
```

## 3. Run Prisma migrations

```bash
npm run prisma:migrate -- --name init
```

This creates the `Event`, `QueueEntry`, and `TicketLock` tables in your database and generates the Prisma client.

## 4. Start the app

From the repository root:

```bash
npm run dev
```

This runs both the server (`http://localhost:4000`) and the client (`http://localhost:5173`) concurrently.

## Demo walkthrough

1. **Create an event** (admin API — no UI for this, use curl/Postman):

   ```bash
   curl -X POST http://localhost:4000/api/admin/events \
     -H "Content-Type: application/json" \
     -d '{
       "name": "Coldplay Simulation",
       "venue": "Mumbai",
       "description": "Demo Event",
       "eventDate": "2026-08-10T18:00:00Z",
       "ticketCount": 5
     }'
   ```

   Note the returned `id`.

2. **Start the waiting room** (short durations recommended for demoing):

   ```bash
   curl -X POST http://localhost:4000/api/admin/events/<EVENT_ID>/start-waiting-room \
     -H "Content-Type: application/json" \
     -d '{ "waitingRoomSeconds": 20, "lockDurationSeconds": 60, "admissionWindowSeconds": 8 }'
   ```

3. Open `http://localhost:5173/events` in the browser (open multiple private/incognito windows to simulate multiple users — each browser gets its own session UUID in `localStorage`). Watch the live countdown.

4. When the countdown ends, click **Book Now** on each window to join the randomized admission pool. After the admission window closes, queue numbers are assigned randomly and the first `ticketCount` positions become eligible with a **Proceed** button and lock timer.

5. Click **Proceed** in an eligible window to claim a ticket, or let a lock timer expire to see the next person promoted live in the other windows. Once tickets run out, remaining users see **Sold Out**.

## Event lifecycle

```
UPCOMING → WAITING_ROOM → BOOKING_OPEN → SOLD_OUT
                                        ↘ COMPLETED (not automated in this MVP)
```

---

# API Reference

Base URL: `http://localhost:4000/api` (or whatever `PORT` you configured).

All request/response bodies are JSON. All errors follow the shape `{ "error": "message" }` (validation errors additionally include a `details` field from Zod).

## Admin API

### `POST /admin/events`

Creates a new event in `UPCOMING` status.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | yes | |
| `venue` | string | yes | |
| `description` | string | no | |
| `eventDate` | string (ISO datetime) | yes | |
| `ticketCount` | integer > 0 | yes | Also sets `ticketsRemaining` |

**Example**

```bash
curl -X POST http://localhost:4000/api/admin/events \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Coldplay Simulation",
    "venue": "Mumbai",
    "description": "Demo Event",
    "eventDate": "2026-08-10T18:00:00Z",
    "ticketCount": 5
  }'
```

**Response `201`**

```json
{
  "id": "uuid",
  "name": "Coldplay Simulation",
  "venue": "Mumbai",
  "description": "Demo Event",
  "eventDate": "2026-08-10T18:00:00.000Z",
  "ticketCount": 5,
  "ticketsRemaining": 5,
  "status": "UPCOMING",
  "waitingRoomSeconds": null,
  "waitingRoomEndsAt": null,
  "admissionWindowSeconds": 8,
  "admissionWindowEndsAt": null,
  "admissionProcessed": false,
  "lockDurationSeconds": null,
  "currentServingNumber": 0,
  "createdAt": "2026-07-02T18:26:54.164Z"
}
```

---

### `POST /admin/events/:id/start-waiting-room`

Opens the waiting room for an event. Only valid while the event is `UPCOMING` — calling it twice, or on an event already past `UPCOMING`, returns `409`. This enforces "only one waiting room per event."

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `waitingRoomSeconds` | integer > 0 | yes | How long the countdown runs before booking opens |
| `lockDurationSeconds` | integer > 0 | yes | How long each claimed ticket lock stays valid |
| `admissionWindowSeconds` | integer > 0 | no (default `8`) | How long the randomized admission pool stays open once booking opens |

**Example**

```bash
curl -X POST http://localhost:4000/api/admin/events/<EVENT_ID>/start-waiting-room \
  -H "Content-Type: application/json" \
  -d '{ "waitingRoomSeconds": 30, "lockDurationSeconds": 240, "admissionWindowSeconds": 8 }'
```

**Response `200`**: the updated `Event` record (status now `WAITING_ROOM`, with `waitingRoomEndsAt` computed).

**Errors**: `404` event not found · `409` event isn't `UPCOMING` · `400` validation failure.

## Public Event API

### `GET /events`
Lists all events, ordered by `eventDate` ascending. Powers the `/events` page.

```bash
curl http://localhost:4000/api/events
```

Returns an array of `Event` records (same shape as the create response).

### `GET /events/:id`
Fetches a single event. Powers the `/event/:id` page.

```bash
curl http://localhost:4000/api/events/<EVENT_ID>
```

Returns the `Event` record, or `404` if it doesn't exist.

## Queue API

### `POST /events/:id/queue/join`

Joins (or re-fetches) the calling session's place in the queue. **Idempotent** — the same `sessionId` calling this repeatedly always gets back its existing entry rather than creating a duplicate, so the client can safely call this on every page load of `/event/:id/queue`.

**Body**

| Field | Type | Required |
|---|---|---|
| `sessionId` | string | yes — a client-generated UUID (see [Session identity](#session-identity)) |

**Behavior**

- If the event is still `UPCOMING` or `WAITING_ROOM` → `409` ("Booking has not opened yet").
- If the event is `SOLD_OUT` or `COMPLETED` and this session never joined → `409` ("This event is sold out").
- If the admission window is still open, the entry is added to the pool with `queueNumber: null`, pending the shuffle.
- If the admission window has already closed, the entry is appended immediately with the next sequential queue number, and may become `ELIGIBLE` on the spot if a ticket slot is free.

**Example**

```bash
curl -X POST http://localhost:4000/api/events/<EVENT_ID>/queue/join \
  -H "Content-Type: application/json" \
  -d '{ "sessionId": "b3e1c2b0-....-uuid" }'
```

**Response `200`**

```json
{
  "entry": {
    "id": "uuid",
    "sessionId": "b3e1c2b0-....-uuid",
    "queueNumber": 11,
    "status": "WAITING",
    "lockedUntil": null
  },
  "ticketsRemaining": 2,
  "currentServingNumber": 5,
  "eventStatus": "BOOKING_OPEN"
}
```

`entry.status` is one of `WAITING | ELIGIBLE | BOOKED | EXPIRED | SKIPPED`. `entry.lockedUntil` is only non-null while `status` is `ELIGIBLE`.

## Booking API

### `POST /events/:id/booking/proceed`

Claims the ticket for the calling session's active lock.

**Body**

| Field | Type | Required |
|---|---|---|
| `sessionId` | string | yes |

**Behavior** — inside a single DB transaction:
1. Validates the session has a `QueueEntry` with status `ELIGIBLE` and an active, non-expired `TicketLock`.
2. Marks the entry `BOOKED`, deactivates the lock, decrements `ticketsRemaining`.
3. If `ticketsRemaining` hits `0`, flips the event to `SOLD_OUT` and broadcasts `sold-out`.
4. Otherwise promotes the next waiting queue entry into the now-open slot.

**Example**

```bash
curl -X POST http://localhost:4000/api/events/<EVENT_ID>/booking/proceed \
  -H "Content-Type: application/json" \
  -d '{ "sessionId": "b3e1c2b0-....-uuid" }'
```

**Response `200`**: `{ "success": true }`

**Errors**:
- `404` — session never joined the queue for this event.
- `409` — no active `ELIGIBLE` lock (already booked / never became eligible / lock already expired and cleaned up).
- `410` — the lock row is still marked active in the DB but its `lockedUntil` has already passed (rare edge case — normally the 1-second scheduler tick expires it first).

## Socket.IO events

Connect a `socket.io-client` to the server origin, then emit `join-event` with an event's `id` to receive that event's broadcasts:

```js
socket.emit("join-event", eventId);
```

All server → client broadcasts below are scoped to room `event:<eventId>` — only clients that joined that room receive them.

| Event | Payload | When |
|---|---|---|
| `waiting-room-started` | `{ eventId, waitingRoomEndsAt, waitingRoomSeconds, lockDurationSeconds }` | Admin calls `start-waiting-room` |
| `countdown-updated` | `{ eventId, remainingSeconds }` | Every second while status is `WAITING_ROOM` |
| `booking-opened` | `{ eventId, admissionWindowEndsAt }` | Waiting-room countdown reaches zero |
| `queue-assigned` | `{ eventId, entries: [{ sessionId, queueNumber }] }` | Admission window closes and the pool is shuffled |
| `queue-updated` | `{ eventId, ticketsRemaining, currentServingNumber, entries: [{ id, sessionId, queueNumber, status, lockedUntil }] }` | After **every** state-changing mutation — the source of truth clients reconcile against |
| `current-serving-updated` | `{ eventId, currentServingNumber }` | Whenever the "now serving" pointer advances |
| `lock-started` | `{ eventId, queueEntryId, sessionId, queueNumber, lockedUntil }` | A queue entry is promoted to `ELIGIBLE` |
| `lock-expired` | `{ eventId, queueEntryId, sessionId }` | A ticket lock's timer runs out unclaimed |
| `booking-successful` | `{ eventId, queueEntryId, sessionId }` | A `Proceed` call succeeds |
| `sold-out` | `{ eventId }` | `ticketsRemaining` hits `0` |

In practice the client mainly listens to `queue-updated` (full snapshot, always correct) plus the coarse event-detail-page events (`waiting-room-started`, `booking-opened`, `sold-out`); the other events exist for semantic completeness / lightweight UI reactions per the spec.

---

# Under the hood

## Data model

Three Prisma models (`server/prisma/schema.prisma`):

- **`Event`** — the source of truth for lifecycle status (`UPCOMING → WAITING_ROOM → BOOKING_OPEN → SOLD_OUT`, plus unused `COMPLETED`), all the timing config (`waitingRoomSeconds`/`waitingRoomEndsAt`, `admissionWindowSeconds`/`admissionWindowEndsAt`, `lockDurationSeconds`), the running `ticketsRemaining` counter, and `currentServingNumber` (see below).
- **`QueueEntry`** — one row per `(eventId, sessionId)` pair (enforced by a unique constraint, which is what makes `queue/join` idempotent). Holds `queueNumber` (null until the shuffle assigns it) and `status` (`WAITING | ELIGIBLE | BOOKED | EXPIRED | SKIPPED`).
- **`TicketLock`** — one row per `QueueEntry` while it's `ELIGIBLE`, with `lockedUntil` and an `active` flag. Deactivated (not deleted) once resolved, for a simple audit trail.

## The scheduler: one poll loop, no per-entity timers

`server/src/services/scheduler.service.ts` runs a single `setInterval` every 1000ms and does three things on every tick:

1. **Waiting rooms**: for every event in `WAITING_ROOM`, compute `waitingRoomEndsAt - now`. If still positive, broadcast `countdown-updated`. If it's crossed zero, flip the event to `BOOKING_OPEN` (`waitingRoom.service.ts#openBooking`), which also sets `admissionWindowEndsAt` and broadcasts `booking-opened`.
2. **Admission windows**: for every `BOOKING_OPEN` event whose `admissionWindowEndsAt` has passed and hasn't been processed yet, run the shuffle-and-assign step (`queue.service.ts#closeAdmissionWindow`).
3. **Lock expiry**: for every active `TicketLock` whose `lockedUntil` has passed, expire it (`booking.service.ts#expireLock`).

This is deliberately **database-driven rather than timer-per-entity** (no `setTimeout` scattered per event/lock). The tradeoff is a worst-case ~1 second of broadcast latency, which is invisible in practice and was explicitly acceptable per the "not production-ready" brief — the upside is the whole system **self-heals across a server restart**: nothing lives only in memory, so if the process crashes mid-countdown, the next tick after restart picks up exactly where the DB says it should.

## Randomized queue assignment (the "admission pool")

Per the spec, queue numbers must **not** be first-come-first-served. The mechanism:

1. The moment an event flips to `BOOKING_OPEN`, the server sets `admissionWindowEndsAt = now + admissionWindowSeconds` (configurable per event, default 8s).
2. Any session that calls `queue/join` before that timestamp is inserted with `queueNumber: null` — it's just sitting in "the pool," not yet ordered.
3. When the scheduler notices the window has closed, `closeAdmissionWindow` pulls every pool entry, runs a **Fisher-Yates shuffle** (`server/src/utils/shuffle.ts`), and assigns `queueNumber` 1..N in that shuffled order — broadcasting `queue-assigned` with the final mapping.
4. Anyone who joins *after* the window has already closed is appended with the next sequential number (not reshuffled) — this keeps the app functional for latecomers without the spec having to define that case; it's a fallback path, not the primary fairness mechanism.

### The race condition (and the fix)

A join request landing in the exact instant the window closes could otherwise straddle two code paths: it might get inserted into the pool (`queueNumber: null`) a moment *after* `closeAdmissionWindow` already read the pool and shuffled it — orphaning that entry forever (never shuffled in, never promoted, permanently stuck).

Fixed by having both `joinQueue` and `closeAdmissionWindow` take a Postgres row lock on the `Event` row (`SELECT ... FOR UPDATE`) before deciding "pool vs. append" / "process the window." Whichever transaction acquires the lock first fully completes (and commits) before the other proceeds, so the two operations can never interleave — see `lockEventRow()` in `server/src/services/queue.service.ts`.

## Eligibility, locks, and "current serving"

At any moment, up to `ticketsRemaining` queue entries are allowed to be `ELIGIBLE` concurrently — each with its own `TicketLock`. `fillOpenSlots()` (`queue.service.ts`) is the single function that enforces this: it compares the current `ELIGIBLE` count against `ticketsRemaining` and promotes the lowest-numbered `WAITING` entries to fill any gap, creating a fresh `TicketLock` (`lockedUntil = now + lockDurationSeconds`) for each. It's called from three places — right after the initial shuffle, after a late join (in case a slot happens to be open), and after every booking/expiry — so the "N eligible slots" invariant holds everywhere, not just at the start.

**"Current Serving"** (`Event.currentServingNumber`) is a simple pointer: the highest `queueNumber` that has ever been promoted to `ELIGIBLE`. `People Ahead` for a given entry is `max(0, queueNumber - currentServingNumber)` — the standard "now serving #N" deli-counter model. It only ever moves forward.

## Booking, expiry, and sold out

- **Proceed** (`booking.service.ts#proceedBooking`) and **lock expiry** (`#expireLock`) both run inside a `prisma.$transaction`: verify the lock, resolve the `QueueEntry` (`BOOKED` or `EXPIRED`), deactivate the `TicketLock`, and call `fillOpenSlots` again to backfill the freed slot — all atomically, so two racing requests can't double-spend the same ticket.
- The moment a `Proceed` drops `ticketsRemaining` to `0`, the event flips straight to `SOLD_OUT` and broadcasts `sold-out` inside the same transaction. No further promotions happen after that; anyone already `ELIGIBLE` with a still-active lock can finish their in-flight `Proceed`, but everyone else just sees Sold Out.

## Real-time sync architecture

- Every event gets its own Socket.IO room, `event:<eventId>` (`server/src/socket/io.ts`). Clients emit `join-event` with the id to subscribe; both the event-detail page and the queue page join it.
- `queue-updated` is broadcast after *every* mutation and carries a full snapshot (`buildQueueSnapshot` in `queue.service.ts`) — every queue entry's status/number/lock, plus `ticketsRemaining` and `currentServingNumber`. This is the single source of truth the client reconciles against; the other, more specific events (`lock-started`, `booking-successful`, etc.) exist mainly for semantic clarity per the spec's event list.
- **Countdowns are never client-computed.** The `Countdown` component (`client/src/components/Countdown.tsx`) only ever ticks locally from an *absolute server timestamp* (`waitingRoomEndsAt` or a lock's `lockedUntil`) — it re-renders every second by comparing that fixed timestamp to `Date.now()`, so a page refresh mid-countdown just re-fetches the same timestamp from `GET /events/:id` and keeps ticking correctly. The client never decides *when* booking opens or a lock expires — it only reflects the server's own broadcasts (`booking-opened`, `lock-expired`, etc.).

## Session identity

No auth. The client generates a `crypto.randomUUID()` on first visit, stores it in `localStorage` (`client/src/lib/session.ts`), and sends it as `sessionId` on every queue/booking request. The `(eventId, sessionId)` unique constraint on `QueueEntry` is what makes `queue/join` safely idempotent — refreshing the queue page never creates a duplicate entry, it just returns the existing one.

## Folder structure

```
server/src/
  controllers/   thin HTTP handlers — parse req, call a service, send JSON
  services/      all business logic (event, waitingRoom, queue, booking, scheduler)
  routes/        Express routers wiring paths to controllers
  socket/        Socket.IO server setup + event name/payload constants
  middleware/    asyncHandler, Zod validate, centralized error handler
  utils/         shuffle (Fisher-Yates), AppError
  prisma/        schema.prisma + migrations
  scripts/       standalone dev tooling (see below), not part of the running app

client/src/
  pages/         EventsPage, EventDetailPage, QueuePage
  components/    EventCard, StatusBadge, Countdown, QueueStats
  lib/           api (fetch wrapper), socket (socket.io-client singleton), session, format
```

## Booking watcher utility (Playwright)

`server/src/scripts/watch-booking.mjs` is a standalone dev/automation tool, unrelated to the app's runtime — it connects to Chrome via CDP, watches tab(s) for a target phrase (e.g. "Book Now"), notifies you, and can click with human-like mouse movement and anti-bot init scripts.

```bash
cd server
node src/scripts/watch-booking.mjs open-chrome   # or: open (isolated Chromium)
node src/scripts/watch-booking.mjs list-tabs     # see open tabs
node src/scripts/watch-booking.mjs watch --url-match localhost:5173
```

For **external ticketing sites**, start Chrome with `--remote-debugging-port=9222`, log in manually, then run `watch` with `--cdp-url` and `--url-match`. Use `--no-click` first to verify detection.

Full CLI, Chrome setup, multi-tab support, stealth, and mouse behavior: **[WATCH_BOOKING.md](WATCH_BOOKING.md)**.
