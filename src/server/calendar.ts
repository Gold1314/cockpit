import ICAL from "ical.js";
import type { Database } from "bun:sqlite";
import { getCache, putCache } from "./db";

// The calendar source: reads the owner's secret ICS link and works out today's events.
// It only ever GETs the link, never writes to the calendar, and never puts the link in a
// response or a log line.

export type CalendarEvent = { title: string; start: string; allDay: boolean };
export type CalendarResult =
  | { status: "not_configured"; variable: "ICS_URL" }
  | { status: "ok"; events: CalendarEvent[]; fetchedAt: string }
  | { status: "stale"; events: CalendarEvent[]; fetchedAt: string; error: string }
  | { status: "failed"; error: string };
export type FetchIcs = (url: string) => Promise<string>;

const CACHE_KEY = "calendar";
const MAX_OCCURRENCES = 100_000; // runaway guard for rules that never reach today

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}
class NotACalendarError extends Error {}

/** Fetches the ICS link with GET, timing out after 5 seconds. The only code that calls the link. */
export const fetchIcsOverHttp: FetchIcs = async (url) => {
  const res = await fetch(url.replace(/^webcal:\/\//i, "https://"), {
    method: "GET",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new HttpError(res.status);
  return res.text();
};

/**
 * The events in `ics` that overlap the local day containing `now` (the server's time zone),
 * all-day events first, then by start time. Throws when `ics` is not a calendar.
 */
export function todayEvents(ics: string, now: Date): CalendarEvent[] {
  let jcal: unknown;
  try {
    jcal = ICAL.parse(ics);
  } catch {
    throw new NotACalendarError();
  }
  if (!Array.isArray(jcal) || jcal[0] !== "vcalendar") throw new NotACalendarError();
  const calendar = new ICAL.Component(jcal);
  for (const tz of calendar.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);

  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const events: CalendarEvent[] = [];
  const add = (title: string, start: ICAL.Time, end: ICAL.Time) => {
    const s = start.toJSDate();
    const e = end.toJSDate();
    // A zero-length event at midnight still belongs to the day it starts on.
    if (s < dayEnd && (e > dayStart || s >= dayStart)) {
      events.push({ title, start: s.toISOString(), allDay: start.isDate });
    }
  };

  const vevents = calendar.getAllSubcomponents("vevent");
  const cancelled = (v: ICAL.Component) => v.getFirstPropertyValue("status") === "CANCELLED";
  // A moved, changed or cancelled instance of a recurring event is its own VEVENT with a
  // RECURRENCE-ID. It is counted once, by its own start, and the series skips the instance it replaces.
  const exceptions = vevents.filter((v) => v.hasProperty("recurrence-id")).map((v) => new ICAL.Event(v));
  for (const ex of exceptions) if (!cancelled(ex.component)) add(ex.summary ?? "", ex.startDate, ex.endDate);

  for (const v of vevents.filter((v) => !v.hasProperty("recurrence-id") && !cancelled(v))) {
    // Passing exceptions explicitly stops ical.js relating every other series' exceptions too.
    const own = exceptions.filter((ex) => ex.uid === v.getFirstPropertyValue("uid"));
    const event = new ICAL.Event(v, { strictExceptions: true, exceptions: own });
    if (!event.isRecurring()) {
      add(event.summary ?? "", event.startDate, event.endDate);
      continue;
    }
    const it = event.iterator();
    for (let i = 0, next = it.next(); next && i < MAX_OCCURRENCES; i++, next = it.next()) {
      if (next.toJSDate() >= dayEnd) break;
      const details = event.getOccurrenceDetails(next);
      if (details.item !== event) continue; // replaced by an exception, counted above
      add(event.summary ?? "", details.startDate, details.endDate);
    }
  }

  return events.sort(
    (a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title),
  );
}

/**
 * Today's events from the ICS link. On success the raw ICS is cached; when the link fails the
 * cached ICS is used, still read for today, so a cache from yesterday shows today's events.
 * Never throws.
 */
export async function loadCalendar(deps: {
  db: Database;
  url: string | undefined;
  fetchIcs: FetchIcs;
  now: Date;
}): Promise<CalendarResult> {
  const { db, url, fetchIcs, now } = deps;
  if (!url) return { status: "not_configured", variable: "ICS_URL" };
  try {
    const ics = await fetchIcs(url);
    const events = todayEvents(ics, now); // parsed before caching, so a broken body never replaces a good cache
    try {
      putCache(db, CACHE_KEY, ics, now);
    } catch (err) {
      console.error(`Calendar cache write failed: ${(err as Error).name}`);
    }
    return { status: "ok", events, fetchedAt: now.toISOString() };
  } catch (err) {
    const error = `Calendar link could not be loaded (${reason(err)})`;
    console.error(error); // the reason only: fetch errors can contain the link
    const cached = getCache(db, CACHE_KEY);
    if (!cached) return { status: "failed", error };
    return { status: "stale", events: todayEvents(cached.body, now), fetchedAt: cached.fetchedAt, error };
  }
}

// A short reason that never includes the error's message, which can contain the link.
function reason(err: unknown): string {
  if (err instanceof HttpError) return err.message;
  if (err instanceof NotACalendarError) return "not a calendar";
  if (err instanceof Error && err.name === "TimeoutError") return "timed out";
  return "network error";
}
