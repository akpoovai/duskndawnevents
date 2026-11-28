"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePortalContext } from "../../components/panel/portal";

type Dashboard = {
  totalClients: number;
  totalEvents: number;
  newEnquiries: number;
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

  const stats: [string, number, string?][] = [
    ["Clients", data.totalClients, "/admin/manage-clients"],
    ["New enquiries", data.newEnquiries ?? 0, "/admin/enquiries"],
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
    </>
  );
}
