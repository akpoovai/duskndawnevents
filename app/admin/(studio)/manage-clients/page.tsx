"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type ManageClient = {
  id: string;
  name: string;
  email: string;
  eventCount: number;
  selectionTotal: number;
  galleryStatus: "ongoing_selection" | "album_issued";
  weddingDate: string;
};

const STATUS_LABEL = {
  ongoing_selection: "Ongoing selection",
  album_issued: "Album issued",
} as const;

export default function ManageClientsPage() {
  const { call, session } = usePortalContext();
  const [clients, setClients] = useState<ManageClient[]>([]);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session) return;
    const path = filter === "all" ? "/api/admin/manage-clients" : `/api/admin/manage-clients?status=${encodeURIComponent(filter)}`;
    call(path)
      .then((rows) => setClients(rows as unknown as ManageClient[]))
      .catch((reason) => setError(reason.message));
  }, [session, call, filter]);

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Album selections</p>
          <h1>Manage clients</h1>
        </div>
        <label className="gallery-filter">
          Filter
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Client status filter">
            <option value="all">All clients</option>
            <option value="ongoing_selection">Ongoing selection</option>
            <option value="album_issued">Album issued</option>
          </select>
        </label>
      </header>
      {error && <p className="panel-error">{error}</p>}
      <div className="compact-card-grid">
        {clients.length === 0 && <p className="panel-status">No clients in this view.</p>}
        {clients.map((client) => (
          <Link className="compact-gallery-card" href={`/admin/manage-clients/${client.id}`} key={client.id}>
            <h2>{client.name}</h2>
            <p className="panel-kicker">{client.weddingDate || "—"}</p>
            <p>{client.selectionTotal} selected</p>
            <span className="tag">{STATUS_LABEL[client.galleryStatus]}</span>
          </Link>
        ))}
      </div>
    </>
  );
}