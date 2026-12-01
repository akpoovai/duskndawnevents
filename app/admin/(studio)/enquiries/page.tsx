"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ENQUIRY_STATUS_LABELS, ENQUIRY_STATUS_OPTIONS } from "../../../lib/panel-constants";
import { usePortalContext } from "../../../components/panel/portal";

type Enquiry = {
  id: string;
  name: string;
  email: string;
  phone: string;
  eventType: string;
  eventDate: string;
  servicesInterestedIn: string;
  status: string;
  createdAt: number;
};

export default function EnquiriesPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");

  const load = useCallback(
    async (search = query, statusFilter = status) => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      const path = params.size ? `/api/admin/enquiries?${params}` : "/api/admin/enquiries";
      const data = await call(path);
      setRows(data as unknown as Enquiry[]);
    },
    [call, query, status],
  );

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Enquiries</p>
          <h1>Website leads</h1>
        </div>
      </header>
      <form
        className="panel-form panel-form--compact"
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get("q") ?? "");
          setQuery(value);
          load(value, status).catch((reason) => setError(reason.message));
        }}
      >
        <label className="panel-span">
          Search
          <input name="q" placeholder="Name, email, phone, event type…" defaultValue={query} />
        </label>
        <label>
          Status
          <select
            value={status}
            onChange={(e) => {
              const next = e.target.value;
              setStatus(next);
              load(query, next).catch((reason) => setError(reason.message));
            }}
          >
            <option value="all">All</option>
            {ENQUIRY_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <button className="panel-button-quiet" type="submit">
          Apply
        </button>
      </form>
      {error && <p className="panel-error">{error}</p>}
      <div className="compact-card-grid">
        {rows.length === 0 && <p className="panel-status">No enquiries in this view.</p>}
        {rows.map((row) => (
          <Link className="compact-gallery-card" href={`/admin/enquiries/${row.id}`} key={row.id}>
            <h2>{row.name}</h2>
            <p className="panel-kicker">
              {row.eventType}
              {row.eventDate ? ` · ${row.eventDate}` : ""}
            </p>
            <p>{row.servicesInterestedIn || "—"}</p>
            <p>{row.phone}</p>
            <span className="tag">{ENQUIRY_STATUS_LABELS[row.status] ?? row.status}</span>
            <span className="panel-kicker">{new Date(row.createdAt).toLocaleString()}</span>
          </Link>
        ))}
      </div>
    </>
  );
}