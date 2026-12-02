"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ENQUIRY_STATUS_LABELS, ENQUIRY_STATUS_OPTIONS } from "../../../lib/panel-constants";
import { usePortalContext } from "../../../components/panel/portal";
import "./enquiries.css";

type Enquiry = {
  id: string;
  name: string;
  email: string;
  phone: string;
  eventType: string;
  eventDate: string;
  location: string;
  venue: string;
  servicesInterestedIn: string;
  status: string;
  createdAt: number;
};

function formatWhen(value: string) {
  if (!value) return "—";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function statusClass(status: string) {
  return `enquiry-status enquiry-status--${status.replace(/[^a-z_]/g, "")}`;
}

export default function EnquiriesPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);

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
    setLoading(true);
    setError("");
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load enquiries."))
      .finally(() => setLoading(false));
  }, [session, load]);

  const filteredView = Boolean(query.trim() || status !== "all");

  return (
    <div className="enquiry-board">
      <header className="enquiry-header">
        <p className="enquiry-kicker">Enquiries</p>
        <h1>Website Enquiries</h1>
        <p className="enquiry-lead">Manage incoming photography enquiries.</p>
      </header>

      <form
        className="enquiry-tools"
        onSubmit={(event) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("q") ?? "");
          setQuery(value);
          setError("");
          setLoading(true);
          load(value, status)
            .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not search enquiries."))
            .finally(() => setLoading(false));
        }}
      >
        <label className="enquiry-search">
          <span className="visually-hidden">Search</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16.5 20 20.5" />
          </svg>
          <input name="q" placeholder="Search by name, email, phone or event type" defaultValue={query} />
        </label>
        <label className="enquiry-field">
          Status
          <select
            value={status}
            aria-label="Enquiry status"
            onChange={(event) => {
              const next = event.target.value;
              setStatus(next);
              setError("");
              setLoading(true);
              load(query, next)
                .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not filter enquiries."))
                .finally(() => setLoading(false));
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
        <button className="enquiry-apply" type="submit">
          Apply
        </button>
      </form>

      {error ? <p className="enquiry-error" role="alert">{error}</p> : null}

      {loading ? (
        <div className="enquiry-skeleton" aria-hidden>
          <span />
          <span />
          <span />
        </div>
      ) : null}

      {!loading && !error && rows.length === 0 ? (
        <div className="enquiry-empty">
          <h2>{filteredView ? "No matching enquiries." : "No enquiries yet."}</h2>
          <p>
            {filteredView
              ? "Nothing matches this search or status."
              : "Website enquiries will appear here when they arrive."}
          </p>
        </div>
      ) : null}

      {!loading && rows.length > 0 ? (
        <div className="enquiry-table-wrap">
          <table className="enquiry-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Contact</th>
                <th>Event type</th>
                <th>Event date</th>
                <th>Location</th>
                <th>Enquiry date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link className="enquiry-name" href={`/admin/enquiries/${row.id}`}>
                      {row.name}
                    </Link>
                  </td>
                  <td>
                    <div className="enquiry-contact">
                      <span>{row.phone || "—"}</span>
                      <small>{row.email}</small>
                    </div>
                  </td>
                  <td>{row.eventType || "—"}</td>
                  <td>{formatWhen(row.eventDate)}</td>
                  <td>{row.venue || row.location || "—"}</td>
                  <td>{row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                  <td>
                    <span className={statusClass(row.status)}>{ENQUIRY_STATUS_LABELS[row.status] ?? row.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
