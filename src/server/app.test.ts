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
