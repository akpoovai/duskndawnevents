"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePortalContext } from "../../components/panel/portal";

type EventCard = {
  id: string;
  name: string;
  date: string;
  location: string;
  status: string;
  selectionCount: number;
  selectionLimit: number;
  selectionsLocked: boolean;
  selectionDeadline: string;
};

export default function ClientHomePage() {
  const { call, session } = usePortalContext();
  const [upcoming, setUpcoming] = useState<EventCard[]>([]);
  const [completed, setCompleted] = useState<EventCard[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session) return;
    call("/api/client/home")
      .then((data) => {
        setUpcoming((data.upcoming as EventCard[]) ?? []);
        setCompleted((data.completed as EventCard[]) ?? []);
      })
      .catch((reason) => setError(reason.message));
  }, [session, call]);

  return (
    <>
      <p className="panel-kicker">Welcome</p>
      <h1>{session?.name ? `Hello, ${session.name}` : "Your events"}</h1>
      {error && <p className="panel-error">{error}</p>}
      <section>
        <h2>Upcoming</h2>
        <div className="panel-list">
          {upcoming.length === 0 && <p className="panel-status">No upcoming events are open for you yet.</p>}
          {upcoming.map((event) => (
            <article className="panel-section" key={event.id}>
              <Link href={`/client/events/${event.id}`}>{event.name}</Link>
              <p>{event.date}{event.location ? ` · ${event.location}` : ""}</p>
              <p>{event.selectionCount}/{event.selectionLimit} selected · {event.selectionsLocked ? "Selection submitted" : "Selection open"}{event.selectionDeadline ? ` · deadline ${event.selectionDeadline}` : ""}</p>
            </article>
          ))}
        </div>
      </section>
      <section>
        <h2>Earlier events</h2>
        <div className="panel-list">
          {completed.length === 0 && <p className="panel-status">Completed events will appear here.</p>}
          {completed.map((event) => (
            <article className="panel-section" key={event.id}>
              <Link href={`/client/events/${event.id}`}>{event.name}</Link>
              <span>{event.date}</span>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
