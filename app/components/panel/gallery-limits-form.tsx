"use client";

type Stats = {
  favouriteCount: number;
  favouriteLimit: number;
  favouriteRemaining: number;
  selectionCount: number;
  selectionLimit: number;
  selectionRemaining: number;
};

export function GalleryLimitsForm({
  stats,
  favLimit,
  selLimit,
  onFavLimit,
  onSelLimit,
  onSave,
  saving,
  error,
  message,
}: {
  stats: Stats;
  favLimit: number;
  selLimit: number;
  onFavLimit: (value: number) => void;
  onSelLimit: (value: number) => void;
  onSave: () => void;
  saving?: boolean;
  error?: string;
  message?: string;
}) {
  return (
    <section className="panel-section gallery-limits-form">
      <p className="panel-kicker">Gallery selection settings</p>
      <p className="panel-status">These limits apply in the client portal. Saving updates Firestore immediately.</p>

      <div className="panel-metrics album-metrics">
        <article>
          <p className="panel-kicker">Favourites in use</p>
          <p>
            {stats.favouriteCount} / {stats.favouriteLimit}
          </p>
          <p className="panel-kicker">{stats.favouriteRemaining} remaining</p>
        </article>
        <article>
          <p className="panel-kicker">Album selections in use</p>
          <p>
            {stats.selectionCount} / {stats.selectionLimit}
          </p>
          <p className="panel-kicker">{stats.selectionRemaining} remaining</p>
        </article>
      </div>

      <form
        className="panel-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <label>
          Favourite photo limit
          <input
            type="number"
            min={1}
            max={5000}
            value={Number.isFinite(favLimit) ? favLimit : ""}
            onChange={(e) => onFavLimit(Number(e.target.value))}
            required
          />
        </label>
        <p className="panel-kicker">Minimum {stats.favouriteCount} (current favourites).</p>

        <label>
          Album photo selection limit
          <input
            type="number"
            min={1}
            max={5000}
            value={Number.isFinite(selLimit) ? selLimit : ""}
            onChange={(e) => onSelLimit(Number(e.target.value))}
            required
          />
        </label>
        <p className="panel-kicker">Minimum {stats.selectionCount} (current album selections).</p>

        <button className="panel-button" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save limits"}
        </button>
      </form>

      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
    </section>
  );
}