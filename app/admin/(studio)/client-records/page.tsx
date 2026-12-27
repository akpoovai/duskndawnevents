"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";
import { clientRecordClearPhrase } from "../../../lib/studio/client-record-clear";
import "./archive.css";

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

function formatWeddingDate(value: string) {
  if (!value) return "—";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function coupleLine(row: RecordRow) {
  const names = [row.brideName, row.groomName].filter(Boolean);
  return names.length > 0 ? names.join(" · ") : "—";
}

export default function ClientRecordsPage() {
  const { call, session } = usePortalContext();
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearCount, setClearCount] = useState<number | null>(null);
  const [typedConfirm, setTypedConfirm] = useState("");
  const [clearing, setClearing] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [recordDeleteId, setRecordDeleteId] = useState<string | null>(null);
  const [recordDeleteInfo, setRecordDeleteInfo] = useState<{
    clientName: string;
    linkedClientExists: boolean;
    linkedGalleryCount: number;
  } | null>(null);
  const [recordDeleteBusy, setRecordDeleteBusy] = useState(false);
  const [recordDeleteLoading, setRecordDeleteLoading] = useState(false);

  async function load(search = query) {
    const data = await call(`/api/admin/client-records?q=${encodeURIComponent(search)}`);
    setRecords(data as unknown as RecordRow[]);
  }

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoading(true);
    setError("");
    call("/api/admin/client-records?q=")
      .then((data) => {
        if (active) setRecords(data as unknown as RecordRow[]);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load client records.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session, call]);

  const filtered = useMemo(
    () => records.filter((row) => (statusFilter === "all" ? true : row.status === statusFilter)),
    [records, statusFilter],
  );

  const archiveIsClear = !query.trim() && records.length === 0;

  return (
    <div className="archive-board">
      <header className="archive-header">
        <div>
          <p className="archive-kicker">Client Management</p>
          <h1>Client Records</h1>
          <p className="archive-lead">View and manage client records.</p>
        </div>
        {!loading && !query.trim() ? (
          <p className="archive-count">
            {records.length} record{records.length === 1 ? "" : "s"}
          </p>
        ) : null}
      </header>

      <form
        key={formKey}
        className="archive-tools"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("q") ?? "");
          setQuery(value);
          setError("");
          setLoading(true);
          load(value)
            .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not search client records."))
            .finally(() => setLoading(false));
        }}
      >
        <label className="archive-search">
          <span className="visually-hidden">Search client records</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16.5 20 20.5" />
          </svg>
          <input name="q" placeholder="Name, email, phone, or wedding date" defaultValue={query} />
        </label>
        <label className="archive-field">
          Status
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Record status">
            <option value="all">All</option>
            <option value="completed">Completed</option>
            <option value="album_issued">Album issued</option>
          </select>
        </label>
        <div className="archive-actions">
          <button className="archive-search-button" type="submit">
            Search
          </button>
          {session?.role === "owner" ? (
            <button
              className="archive-clear"
              type="button"
              disabled={loading || clearing || (records.length === 0 && !query.trim())}
              onClick={() => {
                setError("");
                setNotice("");
                setTypedConfirm("");
                setClearCount(null);
                setConfirmClear(true);
                call("/api/admin/client-records?q=")
                  .then((data) => setClearCount(Array.isArray(data) ? data.length : 0))
                  .catch((reason) => {
                    setConfirmClear(false);
                    setError(reason instanceof Error ? reason.message : "Could not count client records.");
                  });
              }}
            >
              Clear every record
            </button>
          ) : null}
        </div>
      </form>

      {notice ? <p className="archive-notice" role="status">{notice}</p> : null}
      {error ? <p className="archive-error" role="alert">{error}</p> : null}

      {loading ? (
        <div aria-hidden>
          <div className="archive-skeleton"><span /><span /></div>
        </div>
      ) : null}

      {!loading && !error && filtered.length === 0 && archiveIsClear ? (
        <div className="archive-empty">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
            <path d="M4 7.5h16v12H4z" />
            <path d="M4 7.5 6.5 4.5h11L20 7.5" />
            <path d="M10 12.5h4" />
          </svg>
          <h2>No client records yet.</h2>
          <p>Client records will appear here when available.</p>
        </div>
      ) : null}

      {!loading && !error && filtered.length === 0 && !archiveIsClear ? (
        <div className="archive-empty">
          <h2>No matching client records.</h2>
          <p>{query.trim() ? "No client records match this search." : "No client records match this status."}</p>
        </div>
      ) : null}

      {!loading && filtered.length > 0 ? (
        <div className="archive-list">
          {filtered.map((row) => (
            <article className="archive-card" key={row.id}>
              <div>
                <h2>{row.clientName || "—"}</h2>
                <p className="archive-meta">{coupleLine(row)}</p>
              </div>
              <p className="archive-date">
                {formatWeddingDate(row.weddingDate)}
                <small>Wedding date</small>
              </p>
              <div className="archive-contact">
                <span>{row.email || "—"}</span>
                <small>{row.phone || "—"}</small>
              </div>
              <span className={row.status === "album_issued" ? "archive-status archive-status--issued" : "archive-status"}>
                {STATUS_LABEL[row.status] ?? row.status}
              </span>
              {session?.role === "owner" || session?.role === "staff" ? (
                <button
                  type="button"
                  className="archive-record-delete"
                  aria-label={`Delete record for ${row.clientName || "client"}`}
                  disabled={recordDeleteBusy}
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setRecordDeleteId(row.id);
                    setRecordDeleteInfo(null);
                    setRecordDeleteLoading(true);
                    call(`/api/admin/client-records/${row.id}`)
                      .then((data) => {
                        const payload = data as {
                          clientName?: string;
                          linkedClientExists?: boolean;
                          linkedGalleryCount?: number;
                        };
                        setRecordDeleteInfo({
                          clientName: String(payload.clientName ?? row.clientName ?? ""),
                          linkedClientExists: Boolean(payload.linkedClientExists),
                          linkedGalleryCount: Number(payload.linkedGalleryCount ?? 0),
                        });
                      })
                      .catch((reason) => {
                        setRecordDeleteId(null);
                        setError(reason instanceof Error ? reason.message : "Could not load this record.");
                      })
                      .finally(() => setRecordDeleteLoading(false));
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                    <path d="M4 7h16" />
                    <path d="M9 7V5h6v2" />
                    <path d="M6 7l1 14h10l1-14" />
                    <path d="M10 11v6" />
                    <path d="M14 11v6" />
                  </svg>
                </button>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {recordDeleteId ? (
        <div className="dialog archive-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-record-title">
          <div className="panel-card panel-card--danger">
            <h2 id="delete-record-title">Permanently delete client record?</h2>
            {recordDeleteLoading || !recordDeleteInfo ? (
              <p>Loading record details…</p>
            ) : (
              <>
                <p>
                  This permanently removes the saved Client Records entry for <strong>{recordDeleteInfo.clientName || "this client"}</strong>.
                  It does not delete photos, galleries, or portal logins on its own.
                </p>
                {recordDeleteInfo.linkedClientExists ? (
                  <p role="note">
                    This record is linked to an active client account
                    {recordDeleteInfo.linkedGalleryCount > 0
                      ? ` with ${recordDeleteInfo.linkedGalleryCount} existing gallery${recordDeleteInfo.linkedGalleryCount === 1 ? "" : "ies"}`
                      : ""}
                    . Those galleries and the client login will remain until you remove them separately from Manage Clients.
                  </p>
                ) : null}
              </>
            )}
            <div className="archive-dialog-actions">
              <button
                className="archive-clear"
                type="button"
                disabled={recordDeleteBusy || recordDeleteLoading || !recordDeleteInfo}
                onClick={() => {
                  if (!recordDeleteId) return;
                  setRecordDeleteBusy(true);
                  setError("");
                  call(`/api/admin/client-records/${recordDeleteId}`, { method: "DELETE" })
                    .then(async () => {
                      setRecordDeleteId(null);
                      setRecordDeleteInfo(null);
                      setNotice("Client record deleted.");
                      await load(query);
                    })
                    .catch((reason) => {
                      setError(reason instanceof Error ? reason.message : "Could not delete this client record.");
                    })
                    .finally(() => setRecordDeleteBusy(false));
                }}
              >
                {recordDeleteBusy ? "Deleting…" : "Permanently delete"}
              </button>
              <button
                className="archive-search-button"
                type="button"
                disabled={recordDeleteBusy}
                onClick={() => {
                  if (!recordDeleteBusy) {
                    setRecordDeleteId(null);
                    setRecordDeleteInfo(null);
                  }
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmClear ? (
        <div className="dialog archive-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-records-title">
          <div className="panel-card">
            <h2 id="clear-records-title">Clear every client record?</h2>
            <p>
              {clearCount === null
                ? "Checking how many saved records will be removed."
                : `This removes all ${clearCount} saved client record${clearCount === 1 ? "" : "s"}. It is not limited to one client or to the current search. Active clients, galleries, and photos stay as they are.`}
            </p>
            {clearCount !== null && clearCount > 0 ? (
              <label className="archive-field">
                Type {clientRecordClearPhrase(clearCount)} to confirm
                <input
                  value={typedConfirm}
                  onChange={(event) => setTypedConfirm(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Confirmation"
                />
              </label>
            ) : null}
            <div className="archive-dialog-actions">
              <button
                className="archive-clear"
                type="button"
                disabled={clearing || clearCount === null || clearCount < 1 || typedConfirm.trim() !== clientRecordClearPhrase(clearCount ?? 0)}
                onClick={() => {
                  if (clearCount === null) return;
                  const confirm = clientRecordClearPhrase(clearCount);
                  setClearing(true);
                  setError("");
                  call("/api/admin/client-records", { method: "DELETE", body: JSON.stringify({ confirm }) })
                    .then(async (result) => {
                      const cleared = Number((result as { cleared?: unknown }).cleared ?? clearCount);
                      setQuery("");
                      setFormKey((value) => value + 1);
                      setConfirmClear(false);
                      setTypedConfirm("");
                      setNotice(`Cleared ${cleared} client record${cleared === 1 ? "" : "s"}.`);
                      await load("");
                    })
                    .catch((reason) => {
                      setConfirmClear(false);
                      setError(reason instanceof Error ? reason.message : "Could not clear client records.");
                    })
                    .finally(() => setClearing(false));
                }}
              >
                {clearing ? "Clearing…" : "Clear every record"}
              </button>
              <button className="archive-search-button" type="button" disabled={clearing} onClick={() => setConfirmClear(false)}>
                Keep records
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
