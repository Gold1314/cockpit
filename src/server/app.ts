import { Hono } from "hono";
import type { Database } from "bun:sqlite";
import { addTask, countEvents, listTasks, recordEvent, setTaskDone } from "./db";

// The API. Every route the UI calls lives under /api. /health answers once the app can serve.
export function createApp(db: Database): Hono {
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

  // The page posts here once per load; `bun run stats` counts the mornings from these events.
  app.post("/api/opens", (c) => {
    recordEvent(db, "opened");
    return c.body(null, 204);
  });

  return app;
}
