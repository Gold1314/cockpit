# Cockpit: one tab that shows my whole day

> **Release:** first release · **Kind:** web app · **Owner:** Gold1314

## Problem

A developer and creator who juggles a calendar, GitHub and a task list starts every morning by checking five places (calendar, GitHub notifications, task app, email, Slack) and still misses things. The worst miss is a pull request review that someone else is blocked on: it happened twice last month. Today they cope by tab-hopping and by GitHub email notifications they mostly ignore.

## Evidence

- Five tabs opened every morning to get a picture of the day (the owner's own routine).
- Two missed reviews last month that someone was blocked on (the owner's own count).
- GitHub notification emails are mostly ignored (the owner's own account).
- Assumption: a single page showing calendar, tasks and review requests replaces most of the morning tab-hopping. Validate by the bet below: Cockpit records each day it is opened.
- Assumption: a short brief naming two or three priorities is read rather than skipped. Validate by asking the owner after the two-week window whether the brief changed what they did first.

## Why build it, and why now

The switch: one tab instead of five, loading in under 3 seconds, with a brief that points at the two or three things that matter today. No new account, and the data stays on the owner's machine. Why now: AI models are cheap enough to summarize a day every morning, and the owner wants a personal "AI OS" they own instead of another SaaS subscription.

## Users and the job

- **Primary user:** the owner, a developer and creator working from one computer, at the start of the workday.
- **Job:** When I start my morning, I want to see today's events, my open tasks and the reviews people are waiting on in one place, so I can act on what matters without missing a blocked teammate.
- **Not for:** teams, other people sharing one instance, or anyone who wants to use it from a phone.

## The bet

- **Hypothesis:** If we ship Cockpit, the owner will open it before 10:00 local time on most mornings, because one tab with the day's events, tasks and pending reviews is quicker than five.
- **Signal:** the number of mornings, out of the last 7 days, on which Cockpit was opened before 10:00 local time. Secondary: the number of review requests that stayed open more than 24 hours after Cockpit first showed them.
- **Command:** `bun run stats` prints exactly two lines:
  `mornings_opened_last_7_days: <n>/7`
  `stale_reviews_over_24h: <n>` (prints `n/a` until the GitHub widget exists).
  Phase 1 builds this command.
- **Threshold:** at least 4 of 7 mornings, in each of the two weeks of the window; and 0 stale reviews over 24 hours once the GitHub widget ships.
- **Window:** 14 days, starting the day Phase 3 (GitHub reviews) merges.
- **Wrong if:** fewer than 4 of 7 mornings in either week, or the owner reports they still open GitHub and their calendar before Cockpit.

## Outcome

- Opening one page shows today's calendar events, open tasks, and pull requests waiting on the owner's review.
- Tasks can be added, completed and reordered, and they survive a restart.
- A short morning brief at the top names the two or three things that matter today, written by an AI model when a key is set and by simple rules when it is not.
- Every widget without its key or link says exactly what to add to turn it on.
- The app records each day it is opened, and `bun run stats` reports the bet's numbers.

## Invariants

- Runs locally on the owner's machine; tokens and links live only in a local settings file and are never sent anywhere except the service they belong to.
- Works with no keys at all: the page loads and the tasks widget works with no settings filled in.
- Read only toward every outside service: never writes to the calendar or to GitHub.
- No accounts and no login.
- One widget failing (bad link, service down, expired token) never breaks the page or the other widgets.

## Acceptance

- [ ] With no settings filled in, the page loads, tasks work, and the calendar, GitHub and brief widgets each name the variable to add.
- [ ] With a calendar link set, today's events appear in time order, including a recurring event that falls on today.
- [ ] With a GitHub token set, every open pull request requesting the owner's review is listed with its repository, title and age, oldest first.
- [ ] With an AI key set, the brief is AI-written; without one, a rules-based brief of at most three lines appears.
- [ ] With the calendar and GitHub responses already cached, the page shows all widgets within 3 seconds of opening.
- [ ] `bun run stats` prints both lines of the bet in the stated format.

## Phases

The factory files one phase at a time. Each phase leaves the product working.

### Phase 1: Tasks that stick, today's calendar, and the open counter

- **Proves:** the page loads locally, does its single most important action (keeping a task list), keeps data across restarts, shows that an outside, read-only source can feed a widget without slowing or breaking the page, and measures the bet from day one.
- **Outcome:** the owner opens the page, adds tasks, ticks them off, restarts the app and sees the same list; with a calendar's secret ICS link in the local settings, the page shows today's events in time order, and without it the widget says what to add; each open is recorded and `bun run stats` reports it.
- **Acceptance:**
  - [ ] The app starts with one command; on the page the owner can add a task and mark it complete, start to finish.
  - [ ] After stopping and restarting the app, the open and completed tasks are still there.
  - [ ] With the link set, today's events appear in time order with start time and title, including all-day events and a recurring event that falls today.
  - [ ] Without the link, the calendar widget names the variable to add and the rest of the page works.
  - [ ] If the link fails to load, the last successful events are shown with the time they were fetched; with nothing cached, an error message appears in the widget only.
  - [ ] Opening the page records that day's open; `bun run stats` prints `mornings_opened_last_7_days: <n>/7` and `stale_reviews_over_24h: n/a`, with `0/7` when nothing is recorded.
  - [ ] One command runs every test, and CI runs it on every pull request.
- **Before Phase 2 is filed:** Phase 1 is merged, the owner sees today's events from their real calendar link, and after opening the page once, `bun run stats` prints both lines in the stated format, counting today if the page was opened before 10:00.

### Phase 2: Reorderable tasks

- **Proves:** the task list can be put in the owner's own order of importance.
- **Outcome:** tasks can be reordered and keep their order after a restart.
- **Acceptance:**
  - [ ] Moving a task up or down changes its position, and the order survives a restart.
- **Before Phase 3 is filed:** Phase 2 is merged, and the owner has reordered their real tasks and seen the order survive a restart.

### Phase 3: Reviews waiting on me

- **Proves:** the page catches the review requests that were being missed.
- **Outcome:** with a GitHub token in the local settings, the page lists open pull requests where the owner's review is requested, oldest first, and the stale-review number in `bun run stats` becomes real.
- **Acceptance:**
  - [ ] With the token set, each open pull request requesting the owner's review shows repository, title, author and how long it has waited, oldest first, and opens on GitHub when clicked.
  - [ ] A request waiting more than 24 hours is visibly marked.
  - [ ] Without the token, or with an invalid one, the widget says what to add or fix, and the rest of the page works.
  - [ ] `bun run stats` prints a number for `stale_reviews_over_24h` instead of `n/a`.
- **Before Phase 4 is filed:** Phase 3 is merged, and the owner's real pending review requests appear on the page. The bet's 14-day window starts this day.

### Phase 4: The morning brief

- **Proves:** a short summary at the top tells the owner what matters today.
- **Outcome:** the top of the page shows at most three lines on what matters today, drawn from today's events, open tasks and pending reviews.
- **Acceptance:**
  - [ ] Without an AI key, a rules-based brief appears: oldest pending review, next event, and number of open tasks, at most three lines.
  - [ ] With an AI key, the brief is AI-written from the same inputs, at most three lines, and generated at most once per hour.
  - [ ] If the AI call fails, the rules-based brief is shown with a note that the AI brief is unavailable.
- **Before the release is closed:** Phase 4 is merged and the brief appears with and without a key on the owner's machine.

## Non-goals

- Accounts, login, a hosted version, or a mobile app.
- Writing to the calendar or to GitHub: no creating events, approving or commenting on pull requests.
- Weather, a focus timer, and a notes inbox (nice to have, later release).
- A template for adding custom widgets (later release; widgets are kept independent so it stays possible).
- Email and Slack, even though they are part of today's tab-hopping.
- Syncing tasks with an existing task app.

## Open questions

- [x] Settled 2026-12-05: today's calendar is in Phase 1 with tasks and the open counter, as the requirements' first end-to-end flow; Phase 2 keeps reordering tasks.
- [ ] Confirm: the threshold is 4 of 7 mornings in each of the two weeks (the owner's own "not working" line), counted as a majority of mornings.
- [ ] Confirm: the 14-day window starts the day Phase 3 merges, since the bet compares Cockpit against opening GitHub first.
- [ ] Confirm: "opened" means the page was loaded in a browser; one open per morning is enough to count that day.
- [ ] Confirm: "before 10:00 local time" uses the clock and time zone of the machine running Cockpit.
- [ ] Confirm: "I still open GitHub and my calendar first" is judged by the owner's own report at the end of the window; Cockpit cannot see other apps.
- [ ] Confirm: a stale review is one that is still open more than 24 hours after Cockpit first showed it.
- [ ] Confirm: the AI provider is Anthropic with a small, cheap model by default, and the brief is regenerated at most once per hour.
- [ ] Confirm: Cockpit listens only on this machine (not on the local network).
- [ ] Which rules make the best fallback brief? Settled by the owner reading a week of rules-based briefs in Phase 4.
