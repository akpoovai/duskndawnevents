"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePortalContext } from "../../components/panel/portal";

type Dashboard = {
  totalClients: number;
  totalEvents: number;
  totalEnquiries: number;
  newEnquiries: number;
  followUpEnquiries: number;
  upcoming: number;
  pending: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  galleries: number;
  photosUploaded: number;
  selectionsComplete: number;
  pendingSelections: number;
  pendingPayments: number;
  totalRevenue: number;
  amountCollected: number;
  outstandingBalance: number;
};

type CalendarSummary = {
  today: string;
  todayEvents: { name?: string; clientName?: string; title?: string; date: string; kind?: string }[];
  todayReminders: { id: string; title: string; date: string }[];
  upcomingReminders: { id: string; title: string; date: string }[];
  overdueReminders: { id: string; title: string; date: string }[];
  unreadNotifications: number;
};

export default function AdminHomePage() {
  const { call, session } = usePortalContext();
  const [data, setData] = useState<Dashboard | null>(null);
  const [calendar, setCalendar] = useState<CalendarSummary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session) return;
    Promise.all([call("/api/admin/dashboard"), call("/api/admin/calendar?summary=1")])
      .then(([dashboard, summary]) => {
        setData(dashboard as Dashboard);
        setCalendar(summary as CalendarSummary);
      })
      .catch((reason) => setError(reason.message));
  }, [session, call]);

  if (error) return <p className="panel-error">{error}</p>;
  if (!data) return <p className="panel-status">Loading the studio…</p>;

  const stats: [string, number, string?][] = [
    ["Clients", data.totalClients, "/admin/manage-clients"],
    ["Total enquiries", data.totalEnquiries ?? 0, "/admin/enquiries"],
    ["New enquiries", data.newEnquiries ?? 0, "/admin/enquiries"],
    ["Follow-ups", data.followUpEnquiries ?? 0, "/admin/enquiries"],
    ["Events", data.totalEvents, "/admin/create-gallery"],
    ["Upcoming", data.upcoming, "/admin/calendar"],
    ["Galleries", data.galleries, "/admin/create-gallery"],
    ["Photos", data.photosUploaded ?? 0],
    ["Selections done", data.selectionsComplete],
    ["Selections open", data.pendingSelections],
    ["Pending payments", data.pendingPayments ?? 0, "/admin/events"],
    ["Revenue", data.totalRevenue ?? 0],
    ["Collected", data.amountCollected ?? 0],
    ["Outstanding", data.outstandingBalance ?? 0],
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
        {stats.map(([label, value, href]) => (
          <article className="panel-section" key={label}>
            <p className="panel-kicker">{label}</p>
            {href ? <Link href={href}><strong>{value}</strong></Link> : <strong>{value}</strong>}
          </article>
        ))}
      </section>
      {calendar ? (
        <section className="panel-section">
          <div className="panel-head" style={{ marginBottom: 12 }}>
            <div>
              <p className="panel-kicker">Today · {calendar.today}</p>
              <h2>Calendar &amp; reminders</h2>
            </div>
            <Link className="panel-button-quiet" href="/admin/calendar">
              Open calendar
            </Link>
          </div>
          <div className="panel-split">
            <div>
              <p className="panel-kicker">Today&apos;s events ({calendar.todayEvents.length})</p>
              {calendar.todayEvents.length === 0 && <p className="panel-status">No client events today.</p>}
              {calendar.todayEvents.slice(0, 4).map((row, index) => (
                <Link key={`${row.date}-${index}`} className="panel-link" href={`/admin/calendar?date=${encodeURIComponent(row.date)}`}>
                  {"clientName" in row && row.clientName ? `${row.clientName}${row.name ? ` · ${row.name}` : ""}` : row.title || "Event"}
                </Link>
              ))}
            </div>
            <div>
              <p className="panel-kicker">
                Reminders · {calendar.unreadNotifications} unread notification{calendar.unreadNotifications === 1 ? "" : "s"}
              </p>
              {calendar.overdueReminders.length > 0 && (
                <p>Overdue: {calendar.overdueReminders.map((row) => row.title).join(", ")}</p>
              )}
              {calendar.todayReminders.slice(0, 3).map((row) => (
                <Link key={row.id} href={`/admin/calendar?date=${encodeURIComponent(row.date)}&reminder=${row.id}`}>
                  {row.title}
                </Link>
              ))}
              {calendar.upcomingReminders.slice(0, 3).map((row) => (
                <Link key={row.id} href={`/admin/calendar?date=${encodeURIComponent(row.date)}&reminder=${row.id}`}>
                  {row.date} · {row.title}
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
