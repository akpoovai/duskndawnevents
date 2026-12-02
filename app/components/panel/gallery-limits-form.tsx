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
    <section className="client-gallery-card gallery-limits-form" aria-label="Limits">
      <header className="client-gallery-card-head">
        <div>
          <h2>Limits</h2>
          <p>These limits apply when the client marks favourites and album photos.</p>
        </div>
      </header>

      <div className="client-gallery-limit-stats">
        <article>
          <span>Favourites in use</span>
          <strong>
            {stats.favouriteCount} / {stats.favouriteLimit}
          </strong>
          <em>{stats.favouriteRemaining} remaining</em>
        </article>
        <article>
          <span>Album picks in use</span>
          <strong>
            {stats.selectionCount} / {stats.selectionLimit}
          </strong>
          <em>{stats.selectionRemaining} remaining</em>
        </article>
      </div>

      <form
        className="client-gallery-limit-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className="client-gallery-limit-fields">
          <div>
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
            <p>Cannot be lower than the {stats.favouriteCount} favourites already chosen.</p>
          </div>
          <div>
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
            <p>Cannot be lower than the {stats.selectionCount} album photos already chosen.</p>
          </div>
        </div>
        <button className="client-gallery-add" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save limits"}
        </button>
      </form>

      {message && <p className="client-gallery-note">{message}</p>}
      {error && <p className="client-gallery-alert">{error}</p>}
    </section>
  );
}