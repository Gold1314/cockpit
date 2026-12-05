# Engineering

- **One command checks everything:** `bun run check` runs type checks and every test. Every change keeps it green.
- **Tests:** every behavior change comes with a test that fails without it. Tests are `*.test.ts` beside the code, run by `bun test`. API tests call the Hono app directly against a temporary SQLite file; widget sources are tested with fakes for the calendar, GitHub and AI clients.
- **Runs everywhere:** commands and scripts work on Windows, macOS and Linux, and CI runs the checks on Linux and Windows. No bash-only scripts in the app, and no hard-coded paths or path separators. Tests close every file and database handle before deleting their temporary folders (Windows refuses to delete an open file).
- **Dependencies:** add one only when it removes real work. Say why in the pull request.
- **Data:** never commit `data/`. Schema changes are additive.
- **Failures are never silent:** a save or load that fails shows the user an error and keeps what they typed. Once the user's data is saved, the request succeeds even if a follow-up write (an event, a cache entry) fails; log that failure instead of reporting the save as failed, so a retry never duplicates data.
- **UI state follows the server:** after each request, update the screen from what the server returned (or a functional state update), never from a copy taken before the request, so two quick actions can't overwrite each other.
- **Event and status names live in one list** (`EVENT_TYPES` in `src/server/db.ts`); code imports it rather than typing the strings.
- **Secrets:** read from the environment; `.env.example` lists every variable with a fake value. Never log a token or the ICS link.
- **Widgets are independent:** a widget's failure is contained to its own component and route. A missing key returns a "not configured" result naming the variable, never a 500.
- **Read only:** no code path calls a write endpoint on the calendar or GitHub.
- **No paid calls in tests:** tests never hit a real outside service.
- **UI:** the page works at 390 px wide; every control is reachable by keyboard.
- **Small changes:** one outcome per pull request.
