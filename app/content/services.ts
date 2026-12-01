import type { Photo } from "./site";

export type ServiceOffering = {
  slug: string;
  name: string;
  description: string;
  image: Photo;
  /** Preselect when customer enquires from this card */
  eventType?: string;
  servicesInterestedIn?: string;
};

/** Temporary project images — replace with client service photography later. */
export const serviceOfferings: ServiceOffering[] = [
  {
    slug: "wedding-photography",
    name: "Wedding Photography",
    description: "Full-day coverage with a calm, unobtrusive approach to every ritual and family moment.",
    image: { src: "/images/client-hero/Hero-1.jpg", alt: "Wedding photography by Dusk & Dawn Events" },
    eventType: "Wedding",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "wedding-cinematography",
    name: "Wedding Cinematography",
    description: "Cinematic films that follow the rhythm of your celebration — not a highlight reel template.",
    image: { src: "/images/film.jpg", alt: "Wedding cinematography by Dusk & Dawn Events" },
    eventType: "Wedding",
    servicesInterestedIn: "Videography / Cinematography",
  },
  {
    slug: "candid-photography",
    name: "Candid Photography",
    description: "Unposed moments between preparations, laughter, and quiet glances you did not plan.",
    image: { src: "/images/selected works img/22.jpg", alt: "Candid wedding photography" },
    servicesInterestedIn: "Photography",
  },
  {
    slug: "traditional-photography",
    name: "Traditional Photography",
    description: "Structured coverage of ceremonies, family portraits, and the customs that define your day.",
    image: { src: "/images/selected works img/1 6.JPG", alt: "Traditional wedding photography" },
    servicesInterestedIn: "Photography",
  },
  {
    slug: "pre-wedding-photography",
    name: "Pre-Wedding Photography",
    description: "A relaxed session before the wedding week — for portraits you will keep long after the halls empty.",
    image: { src: "/images/selected works img/DusknDawn-4020.jpg", alt: "Pre-wedding photography" },
    eventType: "Pre-Wedding",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "engagement-photography",
    name: "Engagement Photography",
    description: "Photographs from your engagement ceremony or intimate celebration with family.",
    image: { src: "/images/selected works img/DND08418.jpg", alt: "Engagement photography" },
    eventType: "Engagement",
    servicesInterestedIn: "Photography",
  },
  {
    slug: "reception-coverage",
    name: "Reception Coverage",
    description: "Evening receptions, entrances, and the energy after the main rituals — photo and film options.",
    image: { src: "/images/client-hero/Hero-4.jpg", alt: "Reception coverage" },
    eventType: "Reception",
    servicesInterestedIn: "Photography + Videography",
  },
  {
    slug: "special-events",
    name: "Birthday & Special Events",
    description: "Milestones, celebrations, and gatherings that deserve the same care as a wedding day.",
    image: { src: "/images/hero-3.jpg", alt: "Special event photography" },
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
    description: "Album design and fine prints when you want the day to live in your home, not only on a screen.",
    image: { src: "/images/selected works img/DusknDawn-1227.jpg", alt: "Wedding albums and prints" },
    servicesInterestedIn: "Albums & Prints",
  },
];

export function serviceBySlug(slug: string) {
  return serviceOfferings.find((item) => item.slug === slug);
}