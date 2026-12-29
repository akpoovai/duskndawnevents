import { logo, contact } from "../../content/site";
import { PUBLIC_CONTACT, SITE_NAME, SITE_URL } from "./site-config";

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}${logo.src}`,
    image: `${SITE_URL}${logo.src}`,
    email: PUBLIC_CONTACT.email,
    telephone: PUBLIC_CONTACT.phoneE164,
    sameAs: [contact.instagramHref].filter(Boolean),
    address: {
      "@type": "PostalAddress",
      streetAddress: contact.studioAddressLines.slice(0, 2).join(" "),
      addressLocality: "Aruppukkottai",
      addressRegion: "Tamil Nadu",
      postalCode: "626101",
      addressCountry: "IN",
    },
    areaServed: {
      "@type": "Country",
      name: "India",
    },
    description:
      "Wedding photography, candid photography, cinematic wedding films, pre-wedding and engagement photography for celebrations across India.",
  };
}

export function webSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: SITE_URL,
    name: SITE_NAME,
    publisher: { "@id": `${SITE_URL}/#organization` },
    inLanguage: "en-IN",
  };
}

export function serviceJsonLd(input: {
  name: string;
  description: string;
  path: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: input.name,
    description: input.description,
    provider: { "@id": `${SITE_URL}/#organization` },
    areaServed: {
      "@type": "Country",
      name: "India",
    },
    url: `${SITE_URL}${input.path}`,
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}