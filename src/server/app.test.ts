import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
import { createApp } from "./app";
import { countEvents, openDb, recordEvent } from "./db";

let dir: string;
let db: Database;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-test-"));
  db = openDb(join(dir, "app.db"));
});

afterEach(() => {
  db.close(); // close before deleting: Windows refuses to delete an open file
  rmSync(dir, { recursive: true, force: true });
});

test("health answers ok", async () => {
  const res = await createApp(db).request("/health");
  expect(res.status).toBe(200);
  expect(await res.text()).toBe("ok");
});

test("events are counted by type, with zeros for types not seen", async () => {
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual({ opened: 0 });
  recordEvent(db, "opened");
  recordEvent(db, "opened");
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual({ opened: 2 });
});

test("posting an open records an opened event", async () => {
  const res = await createApp(db).request("/api/opens", { method: "POST" });
  expect(res.status).toBe(204);
  expect(countEvents(db).opened).toBe(1);
});

function stats(dataDir: string): string[] {
  const p = Bun.spawnSync(["bun", "scripts/stats.ts"], { env: { ...process.env, DATA_DIR: dataDir }, stdout: "pipe" });
  return p.stdout.toString().trim().split(/\r?\n/);
}

test("stats prints the two lines, 0/7, with no database at all", () => {
  const empty = mkdtempSync(join(tmpdir(), "stats-test-"));
  try {
    expect(stats(empty)).toEqual(["mornings_opened_last_7_days: 0/7", "stale_reviews_over_24h: n/a"]);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test("stats counts a recorded morning open", () => {
  const d = new Date();
  recordEvent(db, "opened", new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 9, 0));
  db.close(); // let the stats process read it; afterEach closes again harmlessly
  expect(stats(dir)).toEqual(["mornings_opened_last_7_days: 1/7", "stale_reviews_over_24h: n/a"]);
});

// Task tests run with no settings: nothing in the tasks path reads ICS_URL, GITHUB_TOKEN or ANTHROPIC_API_KEY.
function post(app: ReturnType<typeof createApp>, body: unknown) {
  return app.request("/api/tasks", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
}
function patch(app: ReturnType<typeof createApp>, id: number | string, body: unknown) {
  return app.request(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

test("an added task is trimmed, open, and listed", async () => {
  const app = createApp(db);
  const res = await post(app, { text: "  write plan  " });
  expect(res.status).toBe(201);
  const task = await res.json();
  expect(task).toMatchObject({ text: "write plan", done: false, completedAt: null });
  expect(await (await app.request("/api/tasks")).json()).toEqual({ tasks: [task] });
});

test("tasks are listed in the order they were added", async () => {
  const app = createApp(db);
  const first = await (await post(app, { text: "first" })).json();
  const second = await (await post(app, { text: "second" })).json();
  expect(second.position).toBeGreaterThan(first.position);
  const { tasks } = await (await app.request("/api/tasks")).json();
  expect(tasks.map((t: { text: string }) => t.text)).toEqual(["first", "second"]);
});

test("a task can be completed and reopened", async () => {
  const app = createApp(db);
  const { id } = await (await post(app, { text: "ship it" })).json();
  const done = await (await patch(app, id, { done: true })).json();
  expect(done.done).toBe(true);
  expect(done.completedAt).not.toBeNull();
  const reopened = await (await patch(app, id, { done: false })).json();
  expect(reopened).toMatchObject({ done: false, completedAt: null });
});

test("bad task requests are refused with an error", async () => {
  const app = createApp(db);
  for (const body of [{ text: "" }, { text: "   " }, {}, { text: 3 }, "not json"]) {
    const res = await post(app, body);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeString();
  }
  const { id } = await (await post(app, { text: "real" })).json();
  expect((await patch(app, id, { done: "yes" })).status).toBe(400);
  expect((await patch(app, "abc", { done: true })).status).toBe(400);
  const missing = await patch(app, id + 1, { done: true });
  expect(missing.status).toBe(404);
  expect((await missing.json()).error).toBe("Task not found");
});

test("open and completed tasks survive a restart", async () => {
  const path = join(dir, "app.db");
  const before = createApp(db);
  await post(before, { text: "still open" });
  const { id } = await (await post(before, { text: "finished" })).json();
  await patch(before, id, { done: true });
  db.close();
  db = openDb(path); // reassigned so afterEach closes this handle too
  const { tasks } = await (await createApp(db).request("/api/tasks")).json();
  expect(tasks.map((t: { text: string; done: boolean }) => [t.text, t.done])).toEqual([
    ["still open", false],
    ["finished", true],
  ]);
});
