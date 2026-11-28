"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type EventRow = { id: string; name: string; clientName: string; date: string; startTime: string; status: string; location: string };

export default function CalendarPage() {
  const { call, session } = usePortalContext();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [cursor, setCursor] = useState<Date | null>(null);
  const [mode, setMode] = useState<"month" | "year">("month");
  const [error, setError] = useState("");

  useEffect(() => {
    setCursor(new Date());
  }, []);

  useEffect(() => {
    if (!session) return;
    call("/api/admin/events").then((data) => setEvents(data as unknown as EventRow[])).catch((reason) => setError(reason.message));
  }, [session, call]);

  const year = cursor?.getFullYear() ?? 0;
  const month = cursor?.getMonth() ?? 0;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const days = useMemo(() => {
    if (!cursor) return [];
    const count = new Date(year, month + 1, 0).getDate();
    return Array.from({ length: count }, (_, index) => {
      const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`;
      return { key, label: index + 1, events: events.filter((event) => event.date === key) };
    });
  }, [cursor, events, month, year]);
  const upcoming = events.filter((event) => event.date >= today && event.status !== "cancelled").slice(0, 8);

  if (!cursor) return <p className="panel-status">Loading calendar…</p>;

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Calendar</p>
          <h1>{mode === "year" ? year : cursor.toLocaleString("en", { month: "long", year: "numeric" })}</h1>
        </div>
        <div>
          <button className="panel-button-quiet" onClick={() => setMode(mode === "month" ? "year" : "month")}>{mode === "month" ? "Year" : "Month"}</button>
          <button className="panel-button-quiet" onClick={() => setCursor(new Date(mode === "year" ? year - 1 : year, mode === "year" ? 0 : month - 1, 1))}>Previous</button>
          <button className="panel-button-quiet" onClick={() => setCursor(new Date(mode === "year" ? year + 1 : year, mode === "year" ? 0 : month + 1, 1))}>Next</button>
        </div>
      </header>
      {error && <p className="panel-error">{error}</p>}
      {mode === "year" ? (
        <div className="year-grid">
          {Array.from({ length: 12 }, (_, index) => {
            const count = events.filter((event) => event.date.startsWith(`${year}-${String(index + 1).padStart(2, "0")}`)).length;
            return (
              <button className="panel-section" key={index} onClick={() => { setCursor(new Date(year, index, 1)); setMode("month"); }}>
                <strong>{new Date(year, index, 1).toLocaleString("en", { month: "long" })}</strong>
                <span>{count} booking{count === 1 ? "" : "s"}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="calendar-grid">
          {days.map((day) => (
            <div className="calendar-day" key={day.key}>
              <strong>{day.label}</strong>
              {day.events.map((event) => (
                <Link key={event.id} href={`/admin/events/${event.id}`} className={`tag tag-${event.status}`}>{event.startTime} {event.name}</Link>
              ))}
            </div>
          ))}
        </div>
      )}
      <h2>Upcoming</h2>
      <div className="panel-list">
        {upcoming.length === 0 && <p className="panel-status">Nothing upcoming.</p>}
        {upcoming.map((event) => (
          <article className="panel-section" key={event.id}>
            <Link href={`/admin/events/${event.id}`}>{event.name}</Link>
            <span>{event.date} {event.startTime} · {event.clientName} · {event.location}</span>
          </article>
        ))}
      </div>
    </>
  );
}