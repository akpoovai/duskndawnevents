type Props = {
  eventName?: string;
  completedAt: number | null;
};

export function GalleryLockedScreen({ eventName, completedAt }: Props) {
  return (
    <section className="panel-section gallery-locked-screen" aria-labelledby="gallery-locked-title">
      <p className="panel-kicker">Selection submitted</p>
      <h1 id="gallery-locked-title">{eventName ? `${eventName} is locked` : "Your gallery is locked"}</h1>
      <p className="gallery-locked-lead">
        Thank you. Your favourite and album selections have been sent to the studio. This gallery is closed until the team
        reopens it for you.
      </p>
      {completedAt ? (
        <p className="panel-kicker">Submitted {new Date(completedAt).toLocaleString()}</p>
      ) : (
        <p className="panel-kicker">Submission recorded</p>
      )}
      <p className="panel-status">If you need changes, contact Dusk &amp; Dawn and we will reopen your gallery when ready.</p>
    </section>
  );
}