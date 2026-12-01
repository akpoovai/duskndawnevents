"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePortalContext } from "../../../components/panel/portal";

type CalendarEvent = {
  kind: "event";
  id: string;
  eventId: string;
  clientId: string;
  clientName: string;
  name: string;
  type: string;
  date: string;
  venue: string;
  location: string;
  status: string;
  startTime: string;
};

type CalendarFolder = {
  kind: "folder";
  id: string;
  eventId: string;
  clientId: string;
  clientName: string;
  folderId: string;
  name: string;
  date: string;
  status: string;
};

type CalendarReminder = {
  kind: "reminder";
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  status: string;
  notifyAt: number;
};

type Filter = "all" | "events" | "reminders" | "completed";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function CalendarPage() {
  const { call, session } = usePortalContext();
  const search = useSearchParams();
  const [cursor, setCursor] = useState<Date | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [folders, setFolders] = useState<CalendarFolder[]>([]);
  const [reminders, setReminders] = useState<CalendarReminder[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({
    id: "",
    title: "",
    date: "",
    time: "",
    description: "",
    notifyMode: "on_schedule" as "on_schedule" | "start_of_day",
  });

  const monthKey = useMemo(() => {
    if (!cursor) return "";
    return `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
  }, [cursor]);

  const load = useCallback(async () => {
    if (!monthKey) return;
    const data = await call(`/api/admin/calendar?month=${encodeURIComponent(monthKey)}`);
    setEvents((data.events as CalendarEvent[]) ?? []);
    setFolders((data.folders as CalendarFolder[]) ?? []);
    setReminders((data.reminders as CalendarReminder[]) ?? []);
  }, [call, monthKey]);

  useEffect(() => {
    setCursor(new Date());
  }, []);

  useEffect(() => {
    const date = search.get("date");
    const reminder = search.get("reminder");
    if (date) setSelectedDate(date);
    if (reminder) setForm((current) => ({ ...current, id: reminder }));
  }, [search]);

  useEffect(() => {
    if (!session || !monthKey) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load, monthKey]);

  const grid = useMemo(() => {
    if (!cursor) return [];
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const total = new Date(year, month + 1, 0).getDate();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const cells: Array<{ key: string; label: number; empty?: boolean }> = [];
    for (let i = 0; i < offset; i++) cells.push({ key: `blank-${i}`, label: 0, empty: true });
    for (let day = 1; day <= total; day++) {
      const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({ key, label: day });
    }
    return cells;
  }, [cursor]);

  const entriesForDay = useCallback(
    (dateKey: string) => {
      const showEvents = filter === "all" || filter === "events";
      const showReminders = filter === "all" || filter === "reminders" || filter === "completed";
      const dayEvents = showEvents ? events.filter((row) => row.date === dateKey) : [];
      const dayFolders = showEvents ? folders.filter((row) => row.date === dateKey) : [];
      const dayReminders = showReminders
        ? reminders.filter((row) => {
            if (row.date !== dateKey) return false;
            if (filter === "completed") return row.status === "completed";
            if (filter === "reminders") return row.status !== "completed";
            return true;
          })
        : [];
      return { dayEvents, dayFolders, dayReminders };
    },
    [events, folders, reminders, filter],
  );

  async function saveReminder() {
    if (!form.title.trim() || !form.date) {
      setError("Title and date are required.");
      return;
    }
    const payload = {
      title: form.title,
      date: form.date,
      time: form.time,
      description: form.description,
      notifyMode: form.notifyMode,
    };
    if (form.id) {
      await call(`/api/admin/reminders/${form.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      setMessage("Reminder updated.");
    } else {
      await call("/api/admin/reminders", { method: "POST", body: JSON.stringify(payload) });
      setMessage("Reminder created.");
    }
    setForm({ id: "", title: "", date: "", time: "", description: "", notifyMode: "on_schedule" });
    await load();
  }

  if (!cursor) return <p className="panel-status">Loading calendar…</p>;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const selected = selectedDate ? entriesForDay(selectedDate) : null;

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Schedule</p>
          <h1>{cursor.toLocaleString("en", { month: "long", year: "numeric" })}</h1>
        </div>
        <div className="calendar-bar">
          <button type="button" className="panel-button-quiet" onClick={() => setCursor(new Date())}>
            Today
          </button>
          <button
            type="button"
            className="panel-button-quiet"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          >
            Previous
          </button>
          <button
            type="button"
            className="panel-button-quiet"
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          >
            Next
          </button>
          <label className="gallery-filter">
            Filter
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="all">All</option>
              <option value="events">Client events</option>
              <option value="reminders">Reminders</option>
              <option value="completed">Completed</option>
            </select>
          </label>
        </div>
      </header>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}

      <div className="calendar-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="calendar-grid calendar-grid--studio">
        {grid.map((cell) => {
          if (cell.empty || !cell.key.includes("-")) {
            return <div className="calendar-day calendar-day--empty" key={cell.key} />;
          }
          const { dayEvents, dayFolders, dayReminders } = entriesForDay(cell.key);
          const isToday = cell.key === today;
          return (
            <button
              type="button"
              key={cell.key}
              className={`calendar-day calendar-day--button${isToday ? " is-today" : ""}${selectedDate === cell.key ? " is-selected" : ""}`}
              onClick={() => {
                setSelectedDate(cell.key);
                setForm((current) => ({ ...current, date: cell.key }));
              }}
            >
              <strong>{cell.label}</strong>
              {dayEvents.map((event) => (
                <span key={event.id} className="calendar-chip calendar-chip--event">
                  {event.clientName}
                </span>
              ))}
              {dayFolders.map((folder) => (
                <span key={folder.id} className="calendar-chip calendar-chip--folder">
                  {folder.name}
                </span>
              ))}
              {dayReminders.map((reminder) => (
                <span
                  key={reminder.id}
                  className={
                    reminder.status === "completed" ? "calendar-chip calendar-chip--done" : "calendar-chip calendar-chip--reminder"
                  }
                >
                  {reminder.title}
                </span>
              ))}
            </button>
          );
        })}
      </div>

      {selectedDate && selected ? (
        <section className="panel-section calendar-day-panel">
          <header className="panel-head">
            <h2>{selectedDate}</h2>
            <button type="button" className="panel-button-quiet" onClick={() => setSelectedDate(null)}>
              Close
            </button>
          </header>
          <div className="panel-list">
            {selected.dayEvents.length === 0 && selected.dayFolders.length === 0 && selected.dayReminders.length === 0 && (
              <p className="panel-status">No entries on this date.</p>
            )}
            {selected.dayEvents.map((event) => (
              <article className="panel-section" key={event.id}>
                <p className="panel-kicker">Client event · {event.status}</p>
                <strong>{event.name}</strong>
                <p>
                  {event.clientName}
                  {event.location || event.venue ? ` · ${event.location || event.venue}` : ""}
                </p>
                <Link
                  className="panel-button-quiet"
                  href={`/admin/create-gallery?clientId=${encodeURIComponent(event.clientId)}&eventId=${encodeURIComponent(event.eventId)}`}
                >
                  Open gallery
                </Link>
              </article>
            ))}
            {selected.dayFolders.map((folder) => (
              <article className="panel-section" key={folder.id}>
                <p className="panel-kicker">Gallery folder</p>
                <strong>
                  {folder.clientName} · {folder.name}
                </strong>
                <Link
                  className="panel-button-quiet"
                  href={`/admin/create-gallery?clientId=${encodeURIComponent(folder.clientId)}&eventId=${encodeURIComponent(folder.eventId)}`}
                >
                  Open folder workflow
                </Link>
              </article>
            ))}
            {selected.dayReminders.map((reminder) => (
              <article className="panel-section" key={reminder.id}>
                <p className="panel-kicker">Reminder{reminder.status === "completed" ? " · completed" : ""}</p>
                <strong>{reminder.title}</strong>
                <p>{reminder.description || reminder.time || "—"}</p>
                <div className="folder-icon-bar">
                  <button
                    type="button"
                    className="photo-icon"
                    onClick={() =>
                      setForm({
                        id: reminder.id,
                        title: reminder.title,
                        date: reminder.date,
                        time: reminder.time,
                        description: reminder.description,
                        notifyMode: "on_schedule",
                      })
                    }
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="photo-icon"
                    onClick={() =>
                      call(`/api/admin/reminders/${reminder.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ status: reminder.status === "completed" ? "active" : "completed" }),
                      }).then(() => load())
                    }
                  >
                    ✓
                  </button>
                  <button
                    type="button"
                    className="photo-icon photo-icon--delete"
                    onClick={() =>
                      call(`/api/admin/reminders/${reminder.id}`, { method: "DELETE" }).then(() => load())
                    }
                  >
                    ×
                  </button>
                </div>
              </article>
            ))}
          </div>

          <h3>Add / edit reminder</h3>
          <div className="panel-form">
            <label>
              Title
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </label>
            <label>
              Date
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
            </label>
            <label>
              Time
              <input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
            </label>
            <label>
              Notify
              <select
                value={form.notifyMode}
                onChange={(e) => setForm({ ...form, notifyMode: e.target.value as "on_schedule" | "start_of_day" })}
              >
                <option value="on_schedule">On scheduled date/time</option>
                <option value="start_of_day">At start of day</option>
              </select>
            </label>
            <label className="panel-span">
              Notes
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
            </label>
            <button type="button" className="panel-button" onClick={() => saveReminder().catch((reason) => setError(reason.message))}>
              Save reminder
            </button>
            {form.id ? (
              <button
                type="button"
                className="panel-button-quiet"
                onClick={() => setForm({ id: "", title: "", date: selectedDate, time: "", description: "", notifyMode: "on_schedule" })}
              >
                New instead
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </>
  );
}