import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Database } from "bun:sqlite";
import { morningsOpened, openDb, recordEvent } from "./db";

// Every date is built from local components so these pass in any time zone.
const now = new Date(2026, 11, 5, 15, 0);
const at = (daysAgo: number, h: number, min = 0) => new Date(2026, 11, 5 - daysAgo, h, min);

let db: Database;
beforeEach(() => {
  db = openDb(":memory:");
});
afterEach(() => db.close());

test("no opens counts no mornings", () => {
  expect(morningsOpened(db, now)).toBe(0);
});

test("an open before 10:00 counts the day; one at or after 10:00 does not", () => {
  recordEvent(db, "opened", at(0, 10, 0));
  recordEvent(db, "opened", at(0, 10, 30));
  expect(morningsOpened(db, now)).toBe(0);
  recordEvent(db, "opened", at(0, 9, 59));
  expect(morningsOpened(db, now)).toBe(1);
});

test("several morning opens on one day count once", () => {
  recordEvent(db, "opened", at(1, 7, 0));
  recordEvent(db, "opened", at(1, 9, 0));
  expect(morningsOpened(db, now)).toBe(1);
});

test("the window is today and the 6 days before it", () => {
  recordEvent(db, "opened", at(7, 8, 0));
  expect(morningsOpened(db, now)).toBe(0);
  recordEvent(db, "opened", at(6, 8, 0));
  expect(morningsOpened(db, now)).toBe(1);
});

test("different mornings each count", () => {
  recordEvent(db, "opened", at(0, 8, 0));
  recordEvent(db, "opened", at(2, 8, 0));
  recordEvent(db, "opened", at(5, 8, 0));
  expect(morningsOpened(db, now)).toBe(3);
});
