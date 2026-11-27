"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePortalContext } from "../../components/panel/portal";

type Dashboard = {
  totalClients: number;
  totalEvents: number;
  upcoming: number;
  pending: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  galleries: number;
  selectionsComplete: number;
  pendingSelections: number;
  recentClients: { id: string; name: string; email: string }[];
  upcomingEvents: { id: string; name: string; clientName: string; date: string; status: string }[];
};

export default function AdminHomePage() {
  const { call, session } = usePortalContext();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session) return;
    call("/api/admin/dashboard").then((result) => setData(result as Dashboard)).catch((reason) => setError(reason.message));
  }, [session, call]);

  if (error) return <p className="panel-error">{error}</p>;
  if (!data) return <p className="panel-status">Loading the studio…</p>;

  const stats = [
    ["Clients", data.totalClients],
    ["Events", data.totalEvents],
    ["Upcoming", data.upcoming],
    ["Pending", data.pending],
    ["Confirmed", data.confirmed],
    ["Completed", data.completed],
    ["Cancelled", data.cancelled],
    ["Galleries", data.galleries],
    ["Selections done", data.selectionsComplete],
    ["Selections open", data.pendingSelections],
  ];

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Studio</p>
          <h1>Today in the studio</h1>
        </div>
      </header>
      <section className="panel-stats">
        {stats.map(([label, value]) => (
          <article className="panel-section" key={label}>
            <p className="panel-kicker">{label}</p>
            <strong>{value}</strong>
          </article>
        ))}
      </section>
      <div className="panel-split">
        <section>
          <h2>Recent clients</h2>
          <div className="panel-list">
            {data.recentClients.length === 0 && <p className="panel-status">No clients yet. Create the first client to begin.</p>}
            {data.recentClients.map((client) => (
              <article className="panel-section" key={client.id}>
                <Link href={`/admin/clients/${client.id}`}>{client.name}</Link>
                <span>{client.email}</span>
              </article>
            ))}
          </div>
        </section>
        <section>
          <h2>Upcoming events</h2>
          <div className="panel-list">
            {data.upcomingEvents.length === 0 && <p className="panel-status">No upcoming events.</p>}
            {data.upcomingEvents.map((event) => (
              <article className="panel-section" key={event.id}>
                <Link href={`/admin/events/${event.id}`}>{event.name}</Link>
                <span>{event.date} · {event.clientName}</span>
              </article>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
