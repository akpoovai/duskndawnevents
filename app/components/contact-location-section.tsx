import { ContactReveal } from "./contact-reveal";
import { contact, studioMapEmbedSrc, studioMapHref } from "../content/site";

export function ContactLocationSection() {
  return (
    <section className="reach-location" aria-label="Studio location">
      <div className="reach-location-layout">
        <ContactReveal className="reach-location-info">
          <div className="reach-location-block">
            <h2>Find us here</h2>
            <address>
              {contact.studioAddressLines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
          </div>

          <div className="reach-location-block">
            <h2>E-mail</h2>
            <p>
              <a href={contact.gmailHref}>{contact.gmailDisplay}</a>
            </p>
          </div>

          <div className="reach-location-block">
            <h2>Business Hours</h2>
            {contact.businessHours.length > 0 ? (
              <ul>
                {contact.businessHours.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </ContactReveal>

        <ContactReveal className="reach-location-map">
          <iframe
            title="Map of Dusk & Dawn Events, 51, South St, Vellai Kottai, Aruppukkottai, Tamil Nadu 626101"
            src={studioMapEmbedSrc}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
          <a className="reach-location-open" href={studioMapHref} target="_blank" rel="noopener noreferrer">
            Open in Google Maps
          </a>
        </ContactReveal>
      </div>
    </section>
  );
}
