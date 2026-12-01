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
  return (
    <section className="panel-section selection-summary" aria-label="Client selection progress">
      <div className="panel-metrics album-metrics">
        <article>
          <p className="panel-kicker">Gallery photos</p>
          <p>{stats.photoCount}</p>
        </article>
        <article>
          <p className="panel-kicker">Favorites</p>
          <p>
            {stats.favouriteCount} / {stats.favouriteLimit}
          </p>
          <p className="panel-kicker">{stats.favouriteRemaining} remaining</p>
        </article>
        <article>
          <p className="panel-kicker">Album selections</p>
          <p>
            {stats.selectionCount} / {stats.selectionLimit}
          </p>
          <p className="panel-kicker">{stats.selectionRemaining} remaining</p>
        </article>
      </div>
    </section>
  );
}

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

type SelectionGridProps = {
  title: string;
  countLabel: string;
  remainingLabel: string;
  emptyMessage: string;
  items: MediaRecord[];
  call: Call;
  showDualBadges?: boolean;
};

function ClientSelectionGrid({
  title,
  countLabel,
  remainingLabel,
  emptyMessage,
  items,
  call,
  showDualBadges,
}: SelectionGridProps) {
  return (
    <section className="panel-section">
      <header className="panel-head panel-head--compact">
        <div>
          <h2>{title}</h2>
          <p className="panel-kicker">
            {countLabel} · {remainingLabel}
          </p>
        </div>
      </header>
      {items.length === 0 ? (
        <p className="panel-status">{emptyMessage}</p>
      ) : (
        <MediaGrid items={items} call={call} compactIcons showSelectionBadges={showDualBadges} downloads />
      )}
    </section>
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
  return (
    <ClientSelectionGrid
      title="Client favorites"
      countLabel={`${stats.favouriteCount} / ${stats.favouriteLimit} favorites`}
      remainingLabel={`${stats.favouriteRemaining} remaining`}
      emptyMessage="The client has not marked any favorites yet."
      items={items}
      call={call}
      showDualBadges
    />
  );
}

export function ClientAlbumSelectionsView({
  stats,
  items,
  call,
}: {
  stats: SelectionStats;
  items: MediaRecord[];
  call: Call;
}) {
  return (
    <ClientSelectionGrid
      title="Album selections"
      countLabel={`${stats.selectionCount} / ${stats.selectionLimit} selected`}
      remainingLabel={`${stats.selectionRemaining} remaining`}
      emptyMessage="The client has not selected any photos for their album yet."
      items={items}
      call={call}
      showDualBadges
    />
  );
}