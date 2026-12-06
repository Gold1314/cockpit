import { useEffect, useState } from "react";
import type { CalendarEvent, CalendarResult } from "../server/calendar";

// Today's calendar. It loads on its own, and any failure stays inside this widget.
export function Calendar() {
  const [result, setResult] = useState<CalendarResult | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch("/api/calendar")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((body: CalendarResult) => setResult(body))
      .catch(() => setError(true));
  }, []);

  return (
    <section aria-labelledby="calendar-heading">
      <h2 id="calendar-heading">Today</h2>
      {error ? (
        <p role="alert">Couldn't load the calendar.</p>
      ) : result === null ? (
        <p>Loading…</p>
      ) : result.status === "not_configured" ? (
        <p>
          Add <code>{result.variable}</code> to <code>.env</code> (your calendar's secret ICS link), then restart
          Cockpit.
        </p>
      ) : result.status === "failed" ? (
        <p role="alert">{result.error}</p>
      ) : (
        <>
          {result.status === "stale" && (
            <p role="status">Couldn't refresh: showing events fetched at {time(result.fetchedAt)}.</p>
          )}
          <Events events={result.events} />
        </>
      )}
    </section>
  );
}

function Events({ events }: { events: CalendarEvent[] }) {
  if (events.length === 0) return <p>Nothing on your calendar today.</p>;
  return (
    <ul style={{ listStyle: "none", padding: 0 }}>
      {events.map((event, i) => (
        <li key={i}>
          <strong>{event.allDay ? "All day" : time(event.start)}</strong> {event.title}
        </li>
      ))}
    </ul>
  );
}

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
