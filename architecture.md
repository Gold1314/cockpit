# Architecture

## Stack
- Bun (runtime, package manager, test runner), TypeScript strict, React + Vite for the UI, Hono on Bun for the API, SQLite through `bun:sqlite`.
- Why: the bootcamp's supported stack, with the same commands on Windows, macOS and Linux. The kit's `stack/` scaffold is copied in before the factory starts, so no phase scaffolds.

## How it runs
- Install: `bun install`
- Develop: `bun run dev` (Vite dev server for the UI, API server beside it)
- Start (production mode): `bun run start`, one Bun process serving the API and the built UI, reading the port from `PORT` (default 3000)
- Health: `GET /health` answers `200 ok` once the app is ready
- Test everything: `bun run check` (`tsc --noEmit`, then `bun test`). CI runs exactly this.
- The bet's command: `bun run stats`

## Shape
- Browser UI -> HTTP API under `/api` -> one SQLite file. Outside services (ICS link, GitHub API, Anthropic API) are called only by the server, never by the browser, so secrets never reach the page.
- `src/server/app.ts`: the API; one route group per widget under `/api` (tasks, opens, calendar, github, brief), plus `/health`.
- `src/server/db.ts`: the SQLite file and its tables (schema changes are additive), and `EVENT_TYPES`, the one list of event names the server writes and `bun run stats` reads.
- `src/server/main.ts`: production entry; `PORT`, `DATA_DIR` (default `data/`).
- `src/server/` also holds one module per outside source (calendar, GitHub, brief), each returning either data or a "not configured" / "failed" result, never throwing into the route.
- `src/web/`: the React UI. `App.tsx` lays out the page; each widget is its own component that loads its own data, so one slow or failing widget doesn't hold the others.
- `scripts/stats.ts`: the bet's command. Prints the same two-line format with an empty database.
- `scripts/dev.ts`: the dev servers.
- Tests are `*.test.ts` beside the code, run by `bun test`.
- Data lives in one SQLite file under `data/`, created on first start, never committed.

## Data
- **Task:** text, done or not, a position for ordering, created and completed times.
- **Event:** a typed, timestamped record (`EVENT_TYPES`), starting with the page open. Stats counts distinct local dates with an open before 10:00 in the last 7 days.
- **Source cache:** per source (calendar, GitHub), the last successful response and when it was fetched. The page shows the cache first and refreshes it.
- **Review sighting:** per pull request, when Cockpit first showed it and when it was last seen open; stats counts those open more than 24 hours past first sighting.
- **Brief:** the last generated brief, its kind (AI or rules) and when it was made.

## Boundaries
- Secrets: `ICS_URL`, `GITHUB_TOKEN`, `ANTHROPIC_API_KEY` (and optional `ANTHROPIC_MODEL`, default `claude-haiku-5-5`) come from `.env`, never committed; `.env.example` lists each with a fake value. The app starts and `bun run check` passes with none set.
- Read only: the calendar is fetched with GET; GitHub is queried through search for open pull requests with the owner's review requested; no write endpoints are called.
- Outside services down or misconfigured: the widget shows the last cached data with its fetch time, or a message in the widget; the rest of the page is unaffected. Outside calls time out after 5 seconds.
- Tests never call an outside service: calendar, GitHub and AI clients are replaced with fakes.
- Local only: the server binds to `127.0.0.1`; no auth, because it is single user on localhost.
- Times: "today" and "before 10:00" use the server machine's local time zone.

## Decisions made
- ICS parsing: `ical.js`, a maintained library rather than a hand parser, since recurring events and time zones are where hand parsers break. Chosen because it expanded recurrences correctly in `src/server/calendar.test.ts` (EXDATE, moved and cancelled instances, time zones, multi-day all-day events); `node-ical` dropped a multi-day all-day event on its middle day. The calendar caches the raw ICS, not parsed events, so a fallback on a new day still shows that day's events.

## Decisions deferred
- Refresh policy: fetch on page open with the cache shown first; a periodic refresh only if the owner keeps the tab open all day.
- Brief rules: the Phase 4 starting rules are oldest review, next event, open-task count; tuned after the owner reads them.
