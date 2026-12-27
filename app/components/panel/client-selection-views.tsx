"use client";

import { MediaGrid, type MediaRecord } from "./media-grid";

type SelectionStats = {
  photoCount: number;
  favouriteCount: number;
  favouriteLimit: number;
  favouriteRemaining: number;
  selectionCount: number;
  selectionLimit: number;
  selectionRemaining: number;
};

export function ClientSelectionSummary({ stats }: { stats: SelectionStats }) {
  const figures = [
    ["Gallery Photos", stats.photoCount],
    ["Favourites", stats.favouriteCount],
    ["Album Selections", stats.selectionCount],
    ["Remaining Selections", stats.selectionRemaining],
  ] as const;
  return (
    <section className="client-gallery-stats" aria-label="Client selection progress">
      {figures.map(([label, value]) => (
        <article key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </article>
      ))}
    </section>
  );
}

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

function progressWidth(count: number, limit: number) {
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((count / limit) * 100));
}

function SelectionProgress({
  count,
  limit,
  remaining,
  complete,
}: {
  count: number;
  limit: number;
  remaining: number;
  complete: boolean;
}) {
  return (
    <div className="client-gallery-figure">
      <strong>{count}</strong>
      <span>of {limit}</span>
      <span>{remaining} remaining</span>
      <div className={complete ? "client-gallery-meter is-complete" : "client-gallery-meter"} aria-hidden="true">
        <span style={{ width: `${progressWidth(count, limit)}%` }} />
      </div>
    </div>
  );
}

export function ClientFavouritesView({
  stats,
  items,
  call,
}: {
  stats: SelectionStats;
  items: MediaRecord[];
  call: Call;
}) {
  const reached = stats.favouriteCount > 0 && stats.favouriteRemaining <= 0;
  return (
    <section className="client-gallery-card" aria-label="Favourites">
      <header className="client-gallery-card-head">
        <div>
          <h2>Favourites</h2>
          <p>Photographs the client has marked as favourites.</p>
        </div>
        <SelectionProgress
          count={stats.favouriteCount}
          limit={stats.favouriteLimit}
          remaining={stats.favouriteRemaining}
          complete={reached}
        />
      </header>
      {reached ? <p className="client-gallery-note">The favourite limit has been reached.</p> : null}
      {items.length === 0 ? (
        <p className="client-gallery-empty">No favourites yet. Photographs appear here after the client marks them.</p>
      ) : (
        <MediaGrid items={items} call={call} showSelectionBadges downloads />
      )}
    </section>
  );
}

export function ClientAlbumSelectionsView({
  stats,
  items,
  call,
  submitted = false,
  onDownloadZip,
  downloadZipBusy = false,
}: {
  stats: SelectionStats;
  items: MediaRecord[];
  call: Call;
  submitted?: boolean;
  onDownloadZip?: () => Promise<void>;
  downloadZipBusy?: boolean;
}) {
  const reached = stats.selectionCount > 0 && stats.selectionRemaining <= 0;
  const note = items.length === 0
    ? submitted
      ? "The gallery is locked. No album photos were selected."
      : ""
    : submitted
      ? "The client has submitted this album selection."
      : reached
        ? "The album selection limit has been reached."
        : "";
  return (
    <section className="client-gallery-card" aria-label="Album Picks">
      <header className="client-gallery-card-head">
        <div>
          <h2>Selected photos</h2>
          <p>
            {stats.selectionCount} photograph{stats.selectionCount === 1 ? "" : "s"} chosen for the album in this gallery.
          </p>
        </div>
        <SelectionProgress
          count={stats.selectionCount}
          limit={stats.selectionLimit}
          remaining={stats.selectionRemaining}
          complete={submitted || reached}
        />
        {onDownloadZip ? (
          <button
            type="button"
            className="panel-button selection-zip-button"
            disabled={downloadZipBusy || stats.selectionCount === 0}
            onClick={() => void onDownloadZip()}
          >
            {downloadZipBusy ? "Preparing ZIP…" : "Download selected photos (ZIP)"}
          </button>
        ) : null}
      </header>
      {note ? <p className="client-gallery-note">{note}</p> : null}
      {items.length === 0 ? (
        <p className="client-gallery-empty">No album picks yet. Photographs appear here after the client selects them.</p>
      ) : (
        <MediaGrid items={items} call={call} showSelectionBadges downloads />
      )}
    </section>
  );
}