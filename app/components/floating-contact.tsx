import { contact } from "../content/site";

function FloatIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      {children}
    </svg>
  );
}

export function FloatingContact() {
  return (
    <div className="float-stack" aria-label="Quick contact">
      <a className="float-action float-action--phone" href={contact.phoneHref} aria-label={`Call ${contact.phoneDisplay}`}>
        <FloatIcon>
          <path
            fill="currentColor"
            d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"
          />
        </FloatIcon>
      </a>
      <a
        className="float-action float-action--whatsapp"
        href={contact.whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
      >
        <FloatIcon>
          <path
            fill="currentColor"
            d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"
          />
          <path
            fill="currentColor"
            d="M12.036 2.003C6.507 2.003 2.04 6.47 2.04 12s4.467 9.997 9.996 9.997c1.762 0 3.445-.458 4.923-1.33l3.43.88-.884-3.348A9.96 9.96 0 0 0 22.03 12c0-5.53-4.467-9.997-9.994-9.997z"
          />
        </FloatIcon>
      </a>
      <a className="float-action float-action--email" href={contact.gmailHref} aria-label={`Email ${contact.gmailDisplay}`}>
        <FloatIcon>
          <path fill="none" stroke="currentColor" strokeWidth="1.8" d="M4 7h16v10H4z" />
          <path fill="none" stroke="currentColor" strokeWidth="1.8" d="m4 7 8 6 8-6" />
        </FloatIcon>
      </a>
    </div>
  );
}