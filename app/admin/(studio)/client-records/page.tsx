"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type RecordRow = {
  id: string;
  clientName: string;
  brideName: string;
  groomName: string;
  email: string;
  phone: string;
  weddingDate: string;
  status: string;
};

const STATUS_LABEL: Record<string, string> = {
  completed: "Completed",
  album_issued: "Album issued",
};

export default function ClientRecordsPage() {
  const { call, session } = usePortalContext();
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState("");

  async function load(search = query) {
    const data = await call(`/api/admin/client-records?q=${encodeURIComponent(search)}`);
    setRecords(data as unknown as RecordRow[]);
  }

  useEffect(() => {
    if (!session) return;
    load("").catch((reason) => setError(reason.message));
  }, [session]);

  const filtered = useMemo(
    () => records.filter((row) => (statusFilter === "all" ? true : row.status === statusFilter)),
    [records, statusFilter],
  );

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Business history</p>
          <h1>Client records</h1>
        </div>
      </header>
      <form
        className="panel-form panel-form--compact"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("q") ?? "");
          setQuery(value);
          load(value).catch((reason) => setError(reason.message));
        }}
      >
        <label className="panel-span">
          Search
          <input name="q" placeholder="Name, email, phone, wedding date…" defaultValue={query} />
        </label>
        <label>
          Status
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All</option>
            <option value="completed">Completed</option>
            <option value="album_issued">Album issued</option>
          </select>
        </label>
        <button className="panel-button-quiet" type="submit">
          Search
        </button>
      </form>
      {error && <p className="panel-error">{error}</p>}
      <div className="records-table">
        {filtered.length === 0 && <p className="panel-status">No records yet. Entries are created when a client is permanently deleted.</p>}
        {filtered.map((row) => (
          <article className="records-row" key={row.id}>
            <div>
              <h2>{row.clientName}</h2>
              <p className="panel-kicker">
                {row.brideName || "—"} · {row.groomName || "—"}
              </p>
            </div>
            <div>{row.weddingDate || "—"}</div>
            <div>{row.email}</div>
            <div>{row.phone || "—"}</div>
            <div>
              <span className="tag">{STATUS_LABEL[row.status] ?? row.status}</span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}