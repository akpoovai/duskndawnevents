"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePortalContext } from "../../components/panel/portal";

type GalleryCard = {
  id: string;
  name: string;
  date: string;
  location: string;
  selectionCount: number;
  selectionLimit: number;
  selectionsLocked: boolean;
  selectionEnabled: boolean;
};

export default function ClientHomePage() {
  const { call, session } = usePortalContext();
  const [galleries, setGalleries] = useState<GalleryCard[]>([]);
  const [error, setError] = useState("");
  const [documents, setDocuments] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (!session) return;
    Promise.all([call("/api/client/home"), call("/api/client/documents")])
      .then(([data, docs]) => {
        const rows = (data.galleries as GalleryCard[]) ?? (data.upcoming as GalleryCard[]) ?? [];
        setGalleries(rows);
        setDocuments((docs as unknown as { id: string; name: string }[]) ?? []);
      })
      .catch((reason) => setError(reason.message));
  }, [session, call]);

  return (
    <>
      <p className="panel-kicker">Welcome</p>
      <h1>{session?.name ? `Hello, ${session.name}` : "Your galleries"}</h1>
      {error && <p className="panel-error">{error}</p>}
      <section>
        <div className="compact-card-grid">
          {galleries.length === 0 && <p className="panel-status">Your galleries will appear here when the studio opens them.</p>}
          {galleries.map((gallery) => (
            <Link className="compact-gallery-card" href={`/client/events/${gallery.id}`} key={gallery.id}>
              <h2>{gallery.name}</h2>
              <p className="panel-kicker">{gallery.date}</p>
              {gallery.selectionEnabled && (
                <p>
                  {gallery.selectionCount}/{gallery.selectionLimit} selected
                </p>
              )}
            </Link>
          ))}
        </div>
      </section>
      {documents.length > 0 && (
        <section>
          <h2>Documents</h2>
          <div className="panel-list">
            {documents.map((doc) => (
              <article className="panel-section" key={doc.id}>
                <button
                  className="panel-button-quiet"
                  onClick={() =>
                    call(`/api/client/documents?download=${encodeURIComponent(doc.id)}`).then((data) => {
                      window.location.href = String(data.url);
                    })
                  }
                >
                  {doc.name}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}