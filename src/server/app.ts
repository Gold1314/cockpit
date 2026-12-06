import { Hono } from "hono";
import type { Database } from "bun:sqlite";
import { fetchIcsOverHttp, loadCalendar, type FetchIcs } from "./calendar";
import { addTask, countEvents, listTasks, setTaskDone } from "./db";

// The API. Every route the UI calls lives under /api. /health answers once the app can serve.
// Settings come in through `opts`, never from process.env here: `bun test` loads .env, and a
// test that leaves them out must see "not configured", not the owner's real calendar.
export function createApp(db: Database, opts: { icsUrl?: string; fetchIcs?: FetchIcs } = {}): Hono {
  const app = new Hono();
  app.get("/health", (c) => c.text("ok"));
  app.get("/api/events/count", (c) => c.json(countEvents(db)));

  app.get("/api/tasks", (c) => c.json({ tasks: listTasks(db) }));

  app.post("/api/tasks", async (c) => {
    const body = await c.req.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) return c.json({ error: "Task text is required" }, 400);
    return c.json(addTask(db, text), 201);
  });

  app.patch("/api/tasks/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => null);
    if (!Number.isInteger(id)) return c.json({ error: "Task id must be a number" }, 400);
    if (typeof body?.done !== "boolean") return c.json({ error: "done must be true or false" }, 400);
    const task = setTaskDone(db, id, body.done);
    if (!task) return c.json({ error: "Task not found" }, 404);
    return c.json(task);
  });

  // Always 200: whether the calendar loaded is in the body, so a failure stays in its widget.
  app.get("/api/calendar", async (c) =>
    c.json(await loadCalendar({ db, url: opts.icsUrl, fetchIcs: opts.fetchIcs ?? fetchIcsOverHttp, now: new Date() })),
  );

  return app;
}
