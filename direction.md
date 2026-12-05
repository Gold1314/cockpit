# Direction

Cockpit is a local, single-user browser dashboard that shows a developer's whole day in one tab: today's calendar, open tasks, pull requests waiting on their review, and a short morning brief.

## It is
- One page, opened every morning, that replaces checking the calendar, GitHub and a task app separately.
- A set of small, independent widgets: each one works, fails and is configured on its own.
- Local: runs on the owner's machine, keeps its data in a local file and its secrets in `.env`.
- Useful with no keys at all: tasks always work, and every other widget says what to add.
- Honest about its own use: it records the mornings it is opened, and `bun run stats` reports them.

## It is not
- A multi-user, hosted or account-based product. No login, no mobile app.
- A client that writes to outside services. Calendar and GitHub are read only.
- An email or Slack client.
- A full task manager: no projects, tags, due dates or syncing with another task app this release.
- A widget platform: no plugin template, weather, focus timer or notes inbox this release.

## Principles
- The page loads fast: cached data shows first, outside fetches never block the page or another widget.
- A missing key is a message, never an error page.
- Fewer, sharper things in the brief: at most three lines.
- Read only beats convenient: if a feature needs write access to an outside service, it is out.

## Current release
See `PRD.md`.
