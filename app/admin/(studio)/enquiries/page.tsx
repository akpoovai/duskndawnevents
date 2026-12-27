"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ENQUIRY_STATUS_OPTIONS } from "../../../lib/panel-constants";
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
  message: string;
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

function isAwaitingVerification(status: string) {
  return status === "new";
}

function parseEnquiryRows(data: unknown): Enquiry[] {
  if (data === null || data === undefined) return [];
  if (Array.isArray(data)) return data as Enquiry[];
  return [];
}

export default function EnquiriesPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [verifyingId, setVerifyingId] = useState("");

  const load = useCallback(async (search: string, statusFilter: string) => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (statusFilter !== "all") params.set("status", statusFilter);
    const path = params.size ? `/api/admin/enquiries?${params}` : "/api/admin/enquiries";
    const data = (await call(path)) as unknown;
    return parseEnquiryRows(data);
  }, [call]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoading(true);
    setError("");
    load(query, status)
      .then((next) => {
        if (active) setRows(next);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load enquiries.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session, load, query, status]);

  const filteredView = Boolean(query.trim() || status !== "all");

  async function verifyEnquiry(enquiryId: string) {
    if (verifyingId) return;
    setVerifyingId(enquiryId);
    setError("");
    try {
      const updated = (await call(`/api/admin/enquiries/${enquiryId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "contacted" }),
      })) as Enquiry;
      setRows((current) =>
        current.map((row) => (row.id === enquiryId ? { ...row, status: updated.status ?? "contacted" } : row)),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not verify this enquiry.");
    } finally {
      setVerifyingId("");
    }
  }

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
            .then(setRows)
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
                .then(setRows)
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
                <th>Message</th>
                <th>Enquiry date</th>
                <th>Verified</th>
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
                  <td>{row.message || "—"}</td>
                  <td>{row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                  <td className="enquiry-verify-cell">
                    {isAwaitingVerification(row.status) ? (
                      <button
                        type="button"
                        className="enquiry-verify"
                        disabled={verifyingId === row.id}
                        onClick={() => verifyEnquiry(row.id)}
                      >
                        {verifyingId === row.id ? "Verifying…" : "Verify"}
                      </button>
                    ) : (
                      <span className="enquiry-verified" title="Verified" aria-label="Verified">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                          <path
                            d="M6.5 12.5 10 16 18 8"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    )}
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
