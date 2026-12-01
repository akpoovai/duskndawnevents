"use client";

type Props = {
  clientName?: string;
  eventName: string;
  selectionCompletedAt: number | null;
  selectionCount: number;
  favouriteCount: number;
  busy?: boolean;
  onAcknowledge: () => void;
};

export function SelectionCompletionAlert({
  clientName,
  eventName,
  selectionCompletedAt,
  selectionCount,
  favouriteCount,
  busy,
  onAcknowledge,
}: Props) {
  return (
    <section className="panel-section panel-section--alert panel-section--completion">
      <p className="panel-kicker">Client selection completed</p>
      <h2 className="completion-alert-title">
        {clientName ? `${clientName} · ` : ""}
        {eventName}
      </h2>
      <p>
        Submitted {selectionCompletedAt ? new Date(selectionCompletedAt).toLocaleString() : "—"} · {selectionCount} album ·{" "}
        {favouriteCount} favourites
      </p>
      <p className="panel-status">
        Review the Favourites and Album picks tabs, then mark as seen. This only clears admin alerts—the gallery stays locked
        until you use Reopen gallery for client.
      </p>
      <button className="panel-button" type="button" disabled={busy} onClick={onAcknowledge}>
        Mark completion as seen
      </button>
    </section>
  );
}