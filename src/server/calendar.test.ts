import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
import { loadCalendar, todayEvents, type FetchIcs } from "./calendar";
import { getCache, openDb } from "./db";

// Wall-clock times are floating (no Z, no TZID) wherever a test compares local times, so the
// tests pass in any machine time zone. No test calls a real calendar: fetchIcs is always a fake.

const today = new Date(2026, 11, 10, 8); // Thursday 10 December 2026, 08:00 local
const local = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const cal = (...events: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//cockpit//test//EN", ...events, "END:VCALENDAR"].join("\r\n");
const vevent = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");

const standup = vevent(
  "UID:standup",
  "DTSTART:20260601T090000",
  "DTEND:20260601T093000",
  "RRULE:FREQ=WEEKLY;BYDAY=MO,TH",
  "SUMMARY:Standup",
);

test("today's events come back in time order, all-day events first", () => {
  const ics = cal(
    vevent("UID:b", "DTSTART:20261210T140000", "DTEND:20261210T150000", "SUMMARY:Review"),
    vevent("UID:a", "DTSTART:20261210T091500", "DTEND:20261210T100000", "SUMMARY:Dentist"),
    vevent("UID:c", "DTSTART;VALUE=DATE:20261210", "SUMMARY:Holiday"),
  );
  expect(todayEvents(ics, today)).toEqual([
    { title: "Holiday", start: local(10, 0), allDay: true },
    { title: "Dentist", start: local(10, 9, 15), allDay: false },
    { title: "Review", start: local(10, 14), allDay: false },
  ]);
});

test("a weekly event that started months ago appears on its day only", () => {
  expect(todayEvents(cal(standup), today)).toEqual([{ title: "Standup", start: local(10, 9), allDay: false }]);
  expect(todayEvents(cal(standup), new Date(2026, 11, 9, 8))).toEqual([]); // a Wednesday
});

test("an EXDATE on today removes the occurrence", () => {
  const ics = cal(standup.replace("SUMMARY", "EXDATE:20261210T090000\r\nSUMMARY"));
  expect(todayEvents(ics, today)).toEqual([]);
  expect(todayEvents(ics, new Date(2026, 11, 14, 8))).toHaveLength(1); // the next Monday is still there
});

test("moved instances appear at their new time, and other series keep theirs", () => {
  const ics = cal(
    standup,
    vevent("UID:standup", "RECURRENCE-ID:20261210T090000", "DTSTART:20261210T110000", "DTEND:20261210T113000", "SUMMARY:Standup (moved)"),
    vevent("UID:standup", "RECURRENCE-ID:20261214T090000", "DTSTART:20261210T170000", "DTEND:20261210T173000", "SUMMARY:Monday standup, pulled in"),
    // Another series at the same time as the moved instance must not be taken for it.
    vevent("UID:gym", "DTSTART:20260604T090000", "DTEND:20260604T100000", "RRULE:FREQ=WEEKLY;BYDAY=TH", "SUMMARY:Gym"),
  );
  expect(todayEvents(ics, today)).toEqual([
    { title: "Gym", start: local(10, 9), allDay: false },
    { title: "Standup (moved)", start: local(10, 11), allDay: false },
    { title: "Monday standup, pulled in", start: local(10, 17), allDay: false },
  ]);
  expect(todayEvents(ics, new Date(2026, 11, 14, 8))).toEqual([]); // moved out of that Monday
});

test("cancelled events and cancelled instances are absent", () => {
  const ics = cal(
    standup,
    vevent("UID:off", "STATUS:CANCELLED", "DTSTART:20261210T100000", "DTEND:20261210T110000", "SUMMARY:Called off"),
    vevent("UID:standup", "RECURRENCE-ID:20261210T090000", "STATUS:CANCELLED", "DTSTART:20261210T090000", "DTEND:20261210T093000", "SUMMARY:Standup"),
  );
  expect(todayEvents(ics, today)).toEqual([]);
});

test("a multi-day all-day event appears on its middle day", () => {
  const ics = cal(vevent("UID:conf", "DTSTART;VALUE=DATE:20261209", "DTEND;VALUE=DATE:20261212", "SUMMARY:Conference"));
  expect(todayEvents(ics, today)).toEqual([{ title: "Conference", start: local(9, 0), allDay: true }]);
});

test("a TZID event has the right instant, and a UTC-keyed cancellation still applies", () => {
  const berlin = [
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Berlin",
    "BEGIN:STANDARD",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "END:STANDARD",
    "BEGIN:DAYLIGHT",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "END:DAYLIGHT",
    "END:VTIMEZONE",
  ].join("\r\n");
  const ics = cal(
    berlin,
    vevent("UID:lunch", "DTSTART;TZID=Europe/Berlin:20260601T120000", "DTEND;TZID=Europe/Berlin:20260601T130000", "RRULE:FREQ=DAILY", "SUMMARY:Lunch"),
    vevent("UID:lunch", "RECURRENCE-ID:20261210T110000Z", "STATUS:CANCELLED", "DTSTART;TZID=Europe/Berlin:20261210T120000", "SUMMARY:Lunch"),
  );
  // 12:00 in Berlin in winter is 11:00 UTC, which is the same local day for UTC-11 to UTC+12.
  expect(todayEvents(ics, new Date("2026-12-11T11:00:00Z"))).toEqual([
    { title: "Lunch", start: "2026-12-11T11:00:00.000Z", allDay: false },
  ]);
  expect(todayEvents(ics, new Date("2026-12-10T11:00:00Z"))).toEqual([]);
});

test("events yesterday or tomorrow are absent", () => {
  const ics = cal(
    vevent("UID:y", "DTSTART:20261209T230000", "DTEND:20261209T235900", "SUMMARY:Yesterday"),
    vevent("UID:t", "DTSTART:20261211T000000", "DTEND:20261211T010000", "SUMMARY:Tomorrow"),
    vevent("UID:ty", "DTSTART;VALUE=DATE:20261209", "SUMMARY:Yesterday all day"),
  );
  expect(todayEvents(ics, today)).toEqual([]);
});

// loadCalendar: fetch, cache and fall back, with a fake fetchIcs and a temporary database.
let dir: string;
let db: Database;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "calendar-test-"));
  db = openDb(join(dir, "app.db"));
});
afterEach(() => {
  db.close(); // close before deleting: Windows refuses to delete an open file
  rmSync(dir, { recursive: true, force: true });
});

const url = "https://secret.example/abc.ics";
const fails: FetchIcs = async () => {
  throw new Error(`failed ${url}`);
};
const serves = (ics: string): FetchIcs => async () => ics;

test("with no link it says which variable to set, and fetches nothing", async () => {
  let called = false;
  const fetchIcs: FetchIcs = async () => {
    called = true;
    return "";
  };
  expect(await loadCalendar({ db, url: undefined, fetchIcs, now: today })).toEqual({
    status: "not_configured",
    variable: "ICS_URL",
  });
  expect(called).toBe(false);
});

test("a successful fetch returns today's events and caches the calendar", async () => {
  const result = await loadCalendar({ db, url, fetchIcs: serves(cal(standup)), now: today });
  expect(result).toEqual({
    status: "ok",
    events: [{ title: "Standup", start: local(10, 9), allDay: false }],
    fetchedAt: today.toISOString(),
  });
  expect(getCache(db, "calendar")).toEqual({ body: cal(standup), fetchedAt: today.toISOString() });
});

test("a failed fetch shows the cached events with when they were fetched", async () => {
  await loadCalendar({ db, url, fetchIcs: serves(cal(standup)), now: today });
  const later = new Date(2026, 11, 10, 9);
  expect(await loadCalendar({ db, url, fetchIcs: fails, now: later })).toMatchObject({
    status: "stale",
    events: [{ title: "Standup", start: local(10, 9), allDay: false }],
    fetchedAt: today.toISOString(),
  });
});

test("a cache from yesterday is read for today", async () => {
  await loadCalendar({ db, url, fetchIcs: serves(cal(standup)), now: new Date(2026, 11, 7, 8) }); // Monday
  const result = await loadCalendar({ db, url, fetchIcs: fails, now: today });
  expect(result).toMatchObject({ status: "stale", events: [{ title: "Standup", start: local(10, 9) }] });
});

test("a failed fetch with nothing cached is an error", async () => {
  const result = await loadCalendar({ db, url, fetchIcs: fails, now: today });
  expect(result).toEqual({ status: "failed", error: "Calendar link could not be loaded (network error)" });
});

test("a body that is not a calendar never replaces the cache", async () => {
  expect(await loadCalendar({ db, url, fetchIcs: serves("<html>sign in</html>"), now: today })).toEqual({
    status: "failed",
    error: "Calendar link could not be loaded (not a calendar)",
  });
  await loadCalendar({ db, url, fetchIcs: serves(cal(standup)), now: today });
  const result = await loadCalendar({ db, url, fetchIcs: serves(""), now: new Date(2026, 11, 10, 9) });
  expect(result.status).toBe("stale");
  expect(getCache(db, "calendar")).toEqual({ body: cal(standup), fetchedAt: today.toISOString() });
});

test("the link never appears in the result", async () => {
  const result = await loadCalendar({ db, url, fetchIcs: fails, now: today });
  expect(JSON.stringify(result)).not.toContain("secret.example");
});
