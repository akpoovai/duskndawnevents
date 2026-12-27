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
  galleryExpiryDate,
  onFavLimit,
  onSelLimit,
  onGalleryExpiryDate,
  onSave,
  saving,
  error,
  message,
}: {
  stats: Stats;
  favLimit: number;
  selLimit: number;
  galleryExpiryDate?: string;
  onFavLimit: (value: number) => void;
  onSelLimit: (value: number) => void;
  onGalleryExpiryDate?: (value: string) => void;
  onSave: () => void;
  saving?: boolean;
  error?: string;
  message?: string;
}) {
  return (
    <section className="client-gallery-card gallery-limits-form" aria-label="Limits">
      <header className="client-gallery-card-head">
        <div>
          <h2>Limits &amp; access</h2>
          <p>Gallery expiry and selection limits for this client.</p>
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
        {onGalleryExpiryDate && (
          <div className="client-gallery-limit-fields">
            <div>
              <label>
                Gallery expiry date (optional)
                <input
                  type="date"
                  value={galleryExpiryDate ?? ""}
                  onChange={(e) => onGalleryExpiryDate(e.target.value)}
                />
              </label>
              <p>Leave blank for open-ended access. Clients keep access through this date (studio timezone).</p>
            </div>
          </div>
        )}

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
          {saving ? "Saving…" : "Save settings"}
        </button>
      </form>

      {message && <p className="client-gallery-note">{message}</p>}
      {error && <p className="client-gallery-alert">{error}</p>}
    </section>
  );
}