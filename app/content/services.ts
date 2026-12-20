import type { Photo } from "./site";

export type ServiceOffering = {
  slug: string;
  name: string;
  description: string;
  image: Photo & { position?: string };
  /** Preselect when customer enquires from this card */
  eventType?: string;
  servicesInterestedIn?: string;
};

/** Temporary project images — replace with client service photography later. */
export const serviceOfferings: ServiceOffering[] = [
  {
    slug: "wedding-photography",
    name: "Wedding Photography",
    description: "A full day, photographed calmly through every ritual and family moment.",
    image: { src: "/images/selected works img/44.jpg", alt: "Bride and groom in wedding garlands, foreheads touching under warm lights" },
    eventType: "Wedding",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "wedding-cinematography",
    name: "Wedding Cinematography",
    description: "A film that follows the rhythm of the celebration.",
    image: { src: "/images/client-hero/Hero-3.jpg", alt: "Bride and groom seated together in a church", position: "68% center" },
    eventType: "Wedding",
    servicesInterestedIn: "Videography / Cinematography",
  },
  {
    slug: "candid-photography",
    name: "Candid Photography",
    description: "Unposed moments: preparations, laughter, and glances you did not plan.",
    image: { src: "/images/selected works img/6 2.JPG", alt: "Groom fastening an anklet during a temple ceremony" },
    servicesInterestedIn: "Photography",
  },
  {
    slug: "traditional-photography",
    name: "Traditional Photography",
    description: "Ceremonies, family portraits, and the customs that define the day.",
    image: { src: "/images/selected works img/1 6.JPG", alt: "Traditional wedding photography" },
    servicesInterestedIn: "Photography",
  },
  {
    slug: "pre-wedding-photography",
    name: "Pre-Wedding Photography",
    description: "A relaxed session before the wedding, for portraits you will keep.",
    image: { src: "/images/selected works img/DusknDawn-4020.jpg", alt: "Pre-wedding photography" },
    eventType: "Pre-Wedding",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "engagement-photography",
    name: "Engagement Photography",
    description: "Photographs from the engagement, or an intimate celebration with family.",
    image: { src: "/images/client-hero/Hero-2.jpg", alt: "Couple in a green sari and ivory sherwani" },
    eventType: "Engagement",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "reception-coverage",
    name: "Reception Coverage",
    description: "Entrances and the evening after the rituals, in photographs or film.",
    image: { src: "/images/selected works img/2 6.JPG", alt: "Bride and groom in a close portrait beneath reception lights" },
    eventType: "Reception",
    servicesInterestedIn: "Photography + Videography",
  },
  {
    slug: "special-events",
    name: "Birthday & Special Events",
    description: "Milestones and gatherings, photographed with the same care as a wedding.",
    image: { src: "/images/selected works img/22.jpg", alt: "Couple in wedding garlands under an arch of warm lights" },
    eventType: "Birthday",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "maternity-photography",
    name: "Maternity Photography",
    description: "Soft, intimate portraits in the months before your family grows.",
    image: { src: "/images/Whydnd img/Whydnd2.jpg", alt: "Maternity photography" },
    eventType: "Maternity",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "albums-prints",
    name: "Albums & Prints",
    description: "An album and fine prints, so the day can live in your home.",
    image: { src: "/images/selected works img/DusknDawn-1227.jpg", alt: "Wedding albums and prints" },
    servicesInterestedIn: "Albums & Prints",
  },
];

export function serviceBySlug(slug: string) {
  return serviceOfferings.find((item) => item.slug === slug);
}