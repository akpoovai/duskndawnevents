type Status = "none" | "pending" | "approved" | "rejected" | string;

const LABELS: Record<string, string> = {
  none: "Not requested",
  pending: "Request pending",
  approved: "Approved",
  rejected: "Declined",
};

export function downloadStatusLabel(status: Status) {
  return LABELS[status] ?? status;
}

type ClientDownloadPermissionProps = {
  status: Status;
  downloadsEnabled: boolean;
  busy?: boolean;
  usage?: string;
  onRequest: () => void;
};

export function ClientDownloadPermissionBar({
  status,
  downloadsEnabled,
  busy,
  usage,
  onRequest,
}: ClientDownloadPermissionProps) {
  const permitted = status === "approved" && downloadsEnabled;
  const label = downloadStatusLabel(status);

  return (
    <section className="download-permission-bar" aria-label="Download permission">
      <div className="client-download-copy">
        <p className="panel-kicker">Downloads</p>
        <p className="client-download-state">{label}</p>
        {permitted ? (
          <p className="panel-success">Your download permission is approved. Use the Downloads menu when you are ready.</p>
        ) : status === "pending" ? (
          <p className="panel-status">Your download request is pending. The studio will notify you when it is reviewed.</p>
        ) : status === "rejected" ? (
          <p className="panel-error">
            Your download request was declined. Contact the studio if you need help, or submit a new request below.
          </p>
        ) : (
          <p className="panel-status">Downloads require studio approval before your photographs can be downloaded.</p>
        )}
        {usage ? <p className="client-download-usage">{usage}</p> : null}
      </div>
      {!permitted && status !== "pending" && (
        <button className={status === "rejected" ? "panel-button-quiet" : "panel-button"} type="button" disabled={busy} onClick={onRequest}>
          {status === "rejected" ? "Request download permission again" : "Request download permission"}
        </button>
      )}
    </section>
  );
}

type AdminDownloadPermissionProps = {
  clientName?: string;
  eventName: string;
  status: Status;
  requestAt: number | null;
  resolvedAt: number | null;
  busy?: boolean;
  canDecide?: boolean;
  onApprove: () => void;
  onReject: () => void;
};

export function AdminDownloadPermissionPanel({
  clientName,
  eventName,
  status,
  requestAt,
  resolvedAt,
  busy,
  canDecide = false,
  onApprove,
  onReject,
}: AdminDownloadPermissionProps) {
  const label = downloadStatusLabel(status);

  return (
    <>
      {status === "pending" && (
        <section className="panel-section panel-section--alert">
          <p className="panel-kicker">Download permission requested</p>
          <p>
            {clientName ? `${clientName} · ` : ""}
            {eventName}
          </p>
          {requestAt ? <p className="panel-kicker">Requested {new Date(requestAt).toLocaleString()}</p> : null}
          {canDecide ? (
            <div className="panel-actions">
              <button type="button" className="panel-button" disabled={busy} onClick={onApprove}>
                Accept request
              </button>
              <button type="button" className="panel-button-quiet" disabled={busy} onClick={onReject}>
                Reject request
              </button>
            </div>
          ) : (
            <p className="panel-status">A staff member can review this request from the gallery workspace.</p>
          )}
        </section>
      )}
      {status !== "none" && (
        <article className="panel-metric-card panel-metric-card--compact">
          <p className="panel-kicker">Download permission (client)</p>
          <p>
            <span className={`tag tag--download tag--${status}`}>{label}</span>
          </p>
          {requestAt && <p className="panel-kicker">Requested {new Date(requestAt).toLocaleString()}</p>}
          {resolvedAt && status !== "pending" && (
            <p className="panel-kicker">Resolved {new Date(resolvedAt).toLocaleString()}</p>
          )}
        </article>
      )}
    </>
  );
}