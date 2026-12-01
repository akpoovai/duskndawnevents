type Props = {
  reopenedAt: number | null;
  reason: string;
  onReopen: () => void;
  canReopen: boolean;
};

export function GalleryReopenStatus({ reopenedAt, reason, onReopen, canReopen }: Props) {
  if (!reopenedAt && !canReopen) return null;

  return (
    <section className="panel-section gallery-reopen-status panel-section--subtle">
      <p className="panel-kicker">Reopen for client</p>
      {reopenedAt && reason ? (
        <p className="panel-kicker panel-kicker--muted">
          Last reopened {new Date(reopenedAt).toLocaleString()} — {reason.slice(0, 200)}
        </p>
      ) : canReopen ? (
        <p className="panel-kicker panel-kicker--muted">The client cannot view photos until you reopen this gallery.</p>
      ) : null}
      {canReopen && (
        <button type="button" className="panel-button" onClick={onReopen}>
          Reopen gallery for client
        </button>
      )}
    </section>
  );
}