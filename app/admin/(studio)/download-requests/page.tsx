"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { measureThumbnailCssWidth, thumbnailPixelWidth } from "../../../lib/gallery-thumbnail";
import { usePortalContext } from "../../../components/panel/portal";

type DownloadRequestRow = {
  eventId: string;
  clientId: string;
  eventName: string;
  clientName: string;
  requestAt: number;
  selectionCount: number;
  assetIds: string[];
};

export default function AdminDownloadRequestsPage() {
  const { call, user, session } = usePortalContext();
  const [requests, setRequests] = useState<DownloadRequestRow[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const data = await call("/api/admin/download-requests");
    setRequests((data.requests as DownloadRequestRow[]) ?? []);
  }, [call]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load download requests."));
  }, [session, load]);

  useEffect(() => {
    if (!user || requests.length === 0) return;
    let cancelled = false;
    const width = thumbnailPixelWidth(measureThumbnailCssWidth(null), window.devicePixelRatio);
    async function loadPreviews() {
      const token = await user!.getIdToken();
      const map: Record<string, string> = {};
      for (const row of requests) {
        for (const assetId of row.assetIds.slice(0, 12)) {
          try {
            const response = await fetch(`/api/media/${assetId}?preview=1&w=${width}`, {
              headers: { authorization: `Bearer ${token}` },
              cache: "no-store",
            });
            if (!response.ok) continue;
            const blob = await response.blob();
            map[assetId] = URL.createObjectURL(blob);
          } catch {
            /* skip */
          }
        }
      }
      if (!cancelled) setPreviews(map);
    }
    void loadPreviews();
    return () => {
      cancelled = true;
      for (const url of Object.values(previews)) {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, requests]);

  async function decide(row: DownloadRequestRow, decision: "approve" | "reject") {
    const verb = decision === "approve" ? "approve" : "reject";
    if (!window.confirm(`${verb === "approve" ? "Approve" : "Reject"} download access for ${row.selectionCount} photograph(s)?`)) return;
    setBusyId(row.eventId);
    setError("");
    setMessage("");
    try {
      await call(`/api/admin/manage-clients/${row.clientId}/events/${row.eventId}`, {
        method: "POST",
        body: JSON.stringify({ action: "download", decision: verb }),
      });
      setMessage(decision === "approve" ? "Download request approved." : "Download request rejected.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the download request.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="studio-legacy">
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Studio</p>
          <h1>Download Requests</h1>
          <p className="panel-status">Review client download permission requests and approve selected photographs.</p>
        </div>
      </header>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {requests.length === 0 ? (
        <p className="panel-status">No pending download requests.</p>
      ) : (
        <div className="panel-list">
          {requests.map((row) => (
            <article key={row.eventId} className="panel-card">
              <h2>
                {row.clientName} · {row.eventName}
              </h2>
              <p className="panel-kicker">
                {row.selectionCount} photograph{row.selectionCount === 1 ? "" : "s"} · Requested{" "}
                {row.requestAt ? new Date(row.requestAt).toLocaleString() : "recently"}
              </p>
              <div className="photo-grid photo-grid--compact">
                {row.assetIds.slice(0, 12).map((assetId) => (
                  <div key={assetId} className="photo-card photo-card--icons">
                    {previews[assetId] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={previews[assetId]} alt="" />
                    ) : (
                      <span className="panel-status">Loading</span>
                    )}
                  </div>
                ))}
              </div>
              {row.assetIds.length > 12 ? (
                <p className="panel-kicker">+{row.assetIds.length - 12} more photograph(s)</p>
              ) : null}
              <div className="panel-actions">
                <button
                  type="button"
                  className="panel-button"
                  disabled={busyId === row.eventId}
                  onClick={() => void decide(row, "approve")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="panel-button-quiet"
                  disabled={busyId === row.eventId}
                  onClick={() => void decide(row, "reject")}
                >
                  Reject
                </button>
                <Link className="panel-button-quiet" href={`/admin/manage-clients/${row.clientId}/events/${row.eventId}`}>
                  Open gallery
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}