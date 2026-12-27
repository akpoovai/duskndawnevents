"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatGalleryExpiryLabel, galleryExpiryStatus } from "../../lib/studio/gallery-expiry-display";
import { usePortalContext } from "../../components/panel/portal";
import "./client-home.css";

type GalleryCard = {
  id: string;
  name: string;
  date: string;
  location: string;
  selectionCount: number;
  selectionLimit: number;
  selectionsLocked: boolean;
  selectionEnabled: boolean;
  selectionCompletedAt: number | null;
  galleryExpiryDate?: string;
};

function formatDay(value: string) {
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function statusOf(gallery: GalleryCard) {
  if (gallery.selectionCompletedAt) return { label: "Selection completed", tone: "completed" };
  if (gallery.selectionsLocked) return { label: "Selection closed", tone: "closed" };
  if (gallery.selectionEnabled) return { label: "Selection open", tone: "open" };
  return { label: "Gallery available", tone: "available" };
}

export default function ClientHomePage() {
  const { call, session } = usePortalContext();
  const [galleries, setGalleries] = useState<GalleryCard[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    setError("");
    Promise.all([call("/api/client/home"), call("/api/client/documents")])
      .then(([data, docs]) => {
        const rows = (data.galleries as GalleryCard[]) ?? (data.upcoming as GalleryCard[]) ?? [];
        setGalleries(rows);
        setDocuments((docs as unknown as { id: string; name: string }[]) ?? []);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load your galleries."))
      .finally(() => setLoading(false));
  }, [session, call]);

  const clientName = session?.name?.trim() ?? "";

  return (
    <div className="client-home">
      <header>
        <p className="client-home-kicker">Your private space</p>
        <h1>{clientName ? `Welcome back, ${clientName}` : "Welcome back"}</h1>
        <p className="client-home-lead">Your memories, beautifully preserved.</p>
      </header>

      {error && <p className="client-home-error" role="alert">{error}</p>}

      <section className="client-home-section" aria-labelledby="my-galleries">
        <div>
          <h2 id="my-galleries">My Galleries</h2>
          <p className="client-home-lead">Explore your event photographs and manage your selections.</p>
        </div>
        {loading ? (
          <div className="client-home-skeleton" aria-hidden>
            <span />
            <span />
          </div>
        ) : galleries.length === 0 ? (
          <div className="client-home-empty">
            <h3>No galleries yet.</h3>
            <p>Your galleries will appear here when the studio opens them.</p>
          </div>
        ) : (
          <div className="client-gallery-grid">
            {galleries.map((gallery) => {
              const status = statusOf(gallery);
              const limit = Number.isFinite(gallery.selectionLimit) ? gallery.selectionLimit : 0;
              const selected = Number.isFinite(gallery.selectionCount) ? gallery.selectionCount : 0;
              const showProgress = gallery.selectionEnabled || limit > 0;
              const percent = limit > 0 ? Math.min(100, Math.round((selected / limit) * 100)) : 0;
              const when = formatDay(gallery.date);
              const expiry = gallery.galleryExpiryDate?.trim() ?? "";
              const expiryLabel = expiry ? formatGalleryExpiryLabel(expiry) : "";
              const expiryTone = expiry ? galleryExpiryStatus(expiry) : "none";
              return (
                <Link className="client-gallery-card" href={`/client/events/${gallery.id}`} key={gallery.id}>
                  <div>
                    <h3>{gallery.name}</h3>
                    {when ? <p className="client-gallery-date">{when}</p> : null}
                    {expiryLabel ? <p className="client-gallery-date">Access until {expiryLabel}</p> : null}
                    <span className={`client-gallery-status client-gallery-status--${status.tone}`}>{status.label}</span>
                    {expiryTone === "expiring_soon" ? (
                      <span className="client-gallery-status client-gallery-status--closed">Expiring soon</span>
                    ) : null}
                    {expiryTone === "expired" ? (
                      <span className="client-gallery-status client-gallery-status--closed">Expired</span>
                    ) : null}
                  </div>
                  <div className="client-gallery-foot">
                    {showProgress ? (
                      <div className="client-gallery-progress">
                        <small>
                          {selected} / {limit} Photos Selected
                        </small>
                        <span className="client-gallery-track">
                          <i style={{ width: `${percent}%` }} />
                        </span>
                      </div>
                    ) : null}
                    <span className="client-gallery-open">View Gallery</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {documents.length > 0 && (
        <section className="client-home-section" aria-labelledby="client-documents">
          <h2 id="client-documents">Documents</h2>
          <div className="client-doc-list">
            {documents.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() =>
                  call(`/api/client/documents?download=${encodeURIComponent(doc.id)}`).then((data) => {
                    window.location.href = String(data.url);
                  })
                }
              >
                {doc.name}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
