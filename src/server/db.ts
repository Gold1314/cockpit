import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

// Every event the app records, named once. The server writes them and `bun run stats` reads them,
// so both import this list instead of typing the strings. Add your product's events here.
export const EVENT_TYPES = ["opened"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

// One SQLite file holds the app's data. Tables are created here, and schema changes
// are additive: add a table or a column, never drop or rename one.
export function openDb(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    at TEXT NOT NULL
  );`);
  // Done is stored once, as completed_at being set. position orders the list.
  db.exec(`CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );`);
  // Per outside source (e.g. "calendar"), the last successful response body and when it was fetched.
  db.exec(`CREATE TABLE IF NOT EXISTS source_cache (
    source TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );`);
  return db;
}

export function recordEvent(db: Database, type: EventType, at = new Date()): void {
  db.query("INSERT INTO events (type, at) VALUES (?, ?)").run(type, at.toISOString());
}

/** How many events of each type were recorded. Types with none still appear, with 0. */
export function countEvents(db: Database): Record<EventType, number> {
  const counts = Object.fromEntries(EVENT_TYPES.map((t) => [t, 0])) as Record<EventType, number>;
  const rows = db.query("SELECT type, COUNT(*) AS n FROM events GROUP BY type").all() as { type: string; n: number }[];
  for (const row of rows) {
    if ((EVENT_TYPES as readonly string[]).includes(row.type)) counts[row.type as EventType] = row.n;
  }
  return counts;
}

export type Task = {
  id: number;
  text: string;
  done: boolean;
  position: number;
  createdAt: string;
  completedAt: string | null;
};

type TaskRow = { id: number; text: string; position: number; created_at: string; completed_at: string | null };

function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    text: row.text,
    done: row.completed_at !== null,
    position: row.position,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

/** Every task, open and completed, in list order. */
export function listTasks(db: Database): Task[] {
  const rows = db.query("SELECT * FROM tasks ORDER BY position, id").all() as TaskRow[];
  return rows.map(toTask);
}

/** Adds a task at the end of the list. */
export function addTask(db: Database, text: string, at = new Date()): Task {
  const row = db
    .query(
      `INSERT INTO tasks (text, position, created_at)
       VALUES (?, (SELECT COALESCE(MAX(position), 0) + 1 FROM tasks), ?)
       RETURNING *`,
    )
    .get(text, at.toISOString()) as TaskRow;
  return toTask(row);
}

/** Marks a task done (completed at `at`) or not done. Null when no task has that id. */
export function setTaskDone(db: Database, id: number, done: boolean, at = new Date()): Task | null {
  const row = db
    .query("UPDATE tasks SET completed_at = ? WHERE id = ? RETURNING *")
    .get(done ? at.toISOString() : null, id) as TaskRow | null;
  return row ? toTask(row) : null;
}

/** The last successful response cached for a source, or null when there is none. */
export function getCache(db: Database, source: string): { body: string; fetchedAt: string } | null {
  const row = db.query("SELECT body, fetched_at FROM source_cache WHERE source = ?").get(source) as
    | { body: string; fetched_at: string }
    | null;
  return row ? { body: row.body, fetchedAt: row.fetched_at } : null;
}

/** Replaces the cached response for a source. */
export function putCache(db: Database, source: string, body: string, fetchedAt: Date): void {
  db.query(
    `INSERT INTO source_cache (source, body, fetched_at) VALUES (?, ?, ?)
     ON CONFLICT(source) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at`,
  ).run(source, body, fetchedAt.toISOString());
}
