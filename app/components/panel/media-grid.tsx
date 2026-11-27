"use client";

import { useEffect, useState } from "react";

export type MediaRecord = {
  assetId: string;
  filename: string;
  contentType: string;
  selected?: boolean;
};

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

export function MediaGrid({
  items,
  call,
  selectable,
  downloads,
  onSelect,
  onDelete,
}: {
  items: MediaRecord[];
  call: Call;
  selectable?: boolean;
  downloads?: boolean;
  onSelect?: (assetId: string, selected: boolean) => Promise<void>;
  onDelete?: (assetId: string) => Promise<void>;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState("");
  const [visible, setVisible] = useState(24);
  const [pendingDelete, setPendingDelete] = useState<MediaRecord | null>(null);
  const shown = items.slice(0, visible);
  const pageKey = shown.map((item) => item.assetId).join("|");

  useEffect(() => {
    let cancelled = false;
    const page = pageKey ? pageKey.split("|") : [];
    Promise.all(
      page.map(async (assetId) => {
        const data = await call(`/api/media/${assetId}`);
        return [assetId, String(data.url)] as const;
      }),
    )
      .then((entries) => {
        if (!cancelled) setUrls((current) => ({ ...current, ...Object.fromEntries(entries) }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pageKey, call]);

  async function download(assetId: string) {
    const data = await call(`/api/media/${assetId}?download=1`);
    window.location.href = String(data.url);
  }

  const current = open === null ? null : shown[open];

  return (
    <>
      <div className="photo-grid">
        {shown.map((item, index) => (
          <article className="photo-card" key={item.assetId}>
            <button onClick={() => setOpen(index)} aria-label={`Open ${item.filename}`}>
              {urls[item.assetId] ? (
                item.contentType.startsWith("video/") ? <video src={urls[item.assetId]} muted /> : <img src={urls[item.assetId]} alt={item.filename} />
              ) : (
                <span className="panel-status">Loading</span>
              )}
            </button>
            {item.selected && <span className="selected-mark">Selected</span>}
            <strong>{item.filename}</strong>
            <div>
              {selectable && item.contentType.startsWith("image/") && (
                <button
                  className="panel-button-quiet"
                  disabled={busy === item.assetId}
                  onClick={async () => {
                    setBusy(item.assetId);
                    await onSelect?.(item.assetId, !item.selected).finally(() => setBusy(""));
                  }}
                >
                  {item.selected ? "Unselect" : "Select"}
                </button>
              )}
              {downloads && <button className="panel-button-quiet" onClick={() => download(item.assetId)}>Download</button>}
              {onDelete && (
                <button className="panel-button-quiet" onClick={() => setPendingDelete(item)}>
                  Delete
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {current && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={current.filename}>
          <button onClick={() => setOpen((index) => (index && index > 0 ? index - 1 : shown.length - 1))} aria-label="Previous">‹</button>
          {current.contentType.startsWith("video/") ? <video src={urls[current.assetId]} controls autoPlay /> : <img src={urls[current.assetId]} alt={current.filename} />}
          <button onClick={() => setOpen((index) => (index === null || index + 1 >= shown.length ? 0 : index + 1))} aria-label="Next">›</button>
          <button style={{ position: "absolute", top: 16, right: 16 }} onClick={() => setOpen(null)} aria-label="Close">Close</button>
        </div>
      )}
      {visible < items.length && (
        <button className="panel-button-quiet" onClick={() => setVisible((count) => count + 24)}>
          Show more photographs
        </button>
      )}
      {pendingDelete && (
        <div className="dialog">
          <div className="panel-card">
            <h2>Delete this file?</h2>
            <p>{pendingDelete.filename} will be removed from the gallery.</p>
            <button
              className="panel-button"
              onClick={async () => {
                const assetId = pendingDelete.assetId;
                setPendingDelete(null);
                await onDelete?.(assetId);
              }}
            >
              Delete file
            </button>
            <button className="panel-button-quiet" onClick={() => setPendingDelete(null)}>Keep file</button>
          </div>
        </div>
      )}
    </>
  );
}
