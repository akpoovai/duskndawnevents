import type { PortfolioPhoto } from "../../content/site";
import { portfolioCategories, selectedWorks } from "../../content/site";

export type MarketingServicePage = {
  slug: string;
  path: string;
  title: string;
  metaDescription: string;
  h1: string;
  lead: string;
  sections: { heading: string; paragraphs: string[] }[];
  relatedPaths: { href: string; label: string }[];
  portfolioSlug?: string;
  portfolioPhotos: PortfolioPhoto[];
  enquiryService?: string;
  enquiryEventType?: string;
};

function photosFromCategory(slug: string, limit = 4) {
  const category = portfolioCategories.find((item) => item.slug === slug);
  return category?.photos.slice(0, limit) ?? [];
}

function photosFromWorks(limit = 4) {
  return selectedWorks
    .filter((frame) => frame.src && frame.alt && frame.width && frame.height)
    .slice(0, limit)
    .map((frame) => ({
      src: frame.src as string,
      alt: frame.alt as string,
      width: frame.width as number,
      height: frame.height as number,
    }));
}

const sharedRelated = {
  wedding: { href: "/wedding-photography", label: "Wedding photography" },
  candid: { href: "/candid-photography", label: "Candid photography" },
  video: { href: "/wedding-videography", label: "Wedding videography" },
  pre: { href: "/pre-wedding-photography", label: "Pre-wedding photography" },
  engagement: { href: "/engagement-photography", label: "Engagement photography" },
  events: { href: "/event-photography", label: "Event photography" },
  contact: { href: "/contact", label: "Contact" },
  packages: { href: "/packages-and-services", label: "Packages & services" },
};

export const marketingServicePages: MarketingServicePage[] = [
  {
    slug: "wedding-photography",
    path: "/wedding-photography",
    title: "Wedding Photography in India | Dusk & Dawn Events",
    metaDescription:
      "Thoughtful wedding photography across India — ceremonies, family portraits and candid moments. View portfolio work and enquire with Dusk & Dawn Events.",
    h1: "Wedding Photography Across India",
    lead: "Full-day wedding photography for Indian celebrations, from intimate gatherings to multi-day events, delivered with calm direction and honest storytelling.",
    sections: [
      {
        heading: "Coverage that follows your day",
        paragraphs: [
          "We photograph rituals, family groups, and the in-between moments that rarely repeat. Our team plans with you beforehand so the right people are in frame at the right time, without stopping the celebration.",
          "Whether your wedding is in Tamil Nadu or another state, we travel across India for destination and hometown celebrations.",
        ],
      },
      {
        heading: "Candid and composed photographs together",
        paragraphs: [
          "Alongside classic family portraits, we keep an eye open for laughter, quiet glances, and details you might miss while greeting guests. The result is a gallery that feels like your wedding — not a generic shoot.",
        ],
      },
    ],
    relatedPaths: [sharedRelated.candid, sharedRelated.video, sharedRelated.pre, sharedRelated.contact],
    portfolioSlug: "wedding",
    portfolioPhotos: photosFromCategory("wedding"),
    enquiryEventType: "Wedding",
    enquiryService: "Photography",
  },
  {
    slug: "candid-photography",
    path: "/candid-photography",
    title: "Candid Wedding Photography India | Dusk & Dawn Events",
    metaDescription:
      "Natural candid wedding photography across India. Unposed moments, emotions and real celebration stories by Dusk & Dawn Events.",
    h1: "Candid Wedding Photography in India",
    lead: "Unposed wedding photography that respects the flow of your day — we anticipate moments instead of staging them.",
    sections: [
      {
        heading: "Moment-led storytelling",
        paragraphs: [
          "Candid photography works when you forget the camera is there. We use long lenses, careful positioning, and familiarity with Indian wedding timelines to catch glances, tears, and spontaneous joy.",
        ],
      },
      {
        heading: "Pairs with traditional coverage",
        paragraphs: [
          "Most couples choose candid work alongside ceremony and family portraits. We balance both so you receive a complete record of the celebration.",
          "Explore our wedding photography and pre-wedding pages to see how packages can combine.",
        ],
      },
    ],
    relatedPaths: [sharedRelated.wedding, sharedRelated.pre, sharedRelated.engagement, sharedRelated.packages],
    portfolioPhotos: photosFromCategory("couple", 3).length ? photosFromCategory("couple", 3) : photosFromWorks(4),
    enquiryService: "Photography",
  },
  {
    slug: "wedding-videography",
    path: "/wedding-videography",
    title: "Wedding Videography & Cinematic Films India | Dusk & Dawn Events",
    metaDescription:
      "Cinematic wedding films and wedding videography across India. Relive your celebration with thoughtful editing from Dusk & Dawn Events.",
    h1: "Wedding Videography & Cinematic Films",
    lead: "Wedding films that follow the sound, movement, and emotion of your day — edited for clarity, not overload.",
    sections: [
      {
        heading: "Cinematic approach",
        paragraphs: [
          "We film with stable coverage, clean audio where possible, and editing that honours the pace of your rituals. Highlight films and longer documentary cuts can be shaped around how you want to relive the day.",
        ],
      },
      {
        heading: "Works with photography",
        paragraphs: [
          "Many clients book photography and film together so timelines stay coordinated. Our studio plans crew placement in advance to avoid crowding the mandap or stage.",
        ],
      },
    ],
    relatedPaths: [sharedRelated.wedding, sharedRelated.candid, sharedRelated.events, sharedRelated.contact],
    portfolioPhotos: photosFromWorks(4),
    enquiryEventType: "Wedding",
    enquiryService: "Videography / Cinematography",
  },
  {
    slug: "pre-wedding-photography",
    path: "/pre-wedding-photography",
    title: "Pre-Wedding Photography India | Dusk & Dawn Events",
    metaDescription:
      "Pre-wedding photoshoots and couple portraits across India. Scenic, relaxed sessions before your wedding with Dusk & Dawn Events.",
    h1: "Pre-Wedding Photography in India",
    lead: "Relaxed pre-wedding sessions for portraits you will share, print, and revisit before the wedding week begins.",
    sections: [
      {
        heading: "Locations and timing",
        paragraphs: [
          "From beaches and heritage towns to gardens near your city, we help you choose light-friendly locations. Sessions are paced so you can move, change outfits, and still feel at ease on camera.",
        ],
      },
      {
        heading: "Connected to your wedding story",
        paragraphs: [
          "Pre-wedding photographs often become welcome boards, album openings, and social announcements. We deliver files ready for print and sharing.",
        ],
      },
    ],
    relatedPaths: [sharedRelated.engagement, sharedRelated.wedding, sharedRelated.candid, sharedRelated.contact],
    portfolioSlug: "pre-post-wedding",
    portfolioPhotos: photosFromCategory("pre-post-wedding"),
    enquiryEventType: "Pre-Wedding",
    enquiryService: "Photography",
  },
  {
    slug: "engagement-photography",
    path: "/engagement-photography",
    title: "Engagement Photography India | Dusk & Dawn Events",
    metaDescription:
      "Engagement and ring-exchange photography across India. Intimate celebrations and family gatherings covered by Dusk & Dawn Events.",
    h1: "Engagement Photography in India",
    lead: "Photography for engagements, ring ceremonies, and intimate celebrations with family.",
    sections: [
      {
        heading: "Intimate celebrations",
        paragraphs: [
          "Engagements often bring together close family in a shorter timeline. We capture portraits, rituals, and candid interactions without interrupting the flow of the evening.",
        ],
      },
      {
        heading: "Before the wedding season",
        paragraphs: [
          "Many couples follow engagement coverage with a pre-wedding session. We can plan both so your visuals feel consistent heading into the wedding.",
        ],
      },
    ],
    relatedPaths: [sharedRelated.pre, sharedRelated.wedding, sharedRelated.candid, sharedRelated.packages],
    portfolioPhotos: photosFromCategory("couple", 4),
    enquiryEventType: "Engagement",
    enquiryService: "Photography",
  },
  {
    slug: "event-photography",
    path: "/event-photography",
    title: "Event Photography India | Dusk & Dawn Events",
    metaDescription:
      "Receptions, birthdays and special event photography across India. Professional event coverage by Dusk & Dawn Events.",
    h1: "Event Photography Across India",
    lead: "Photography for receptions, milestones, and family celebrations beyond the wedding day.",
    sections: [
      {
        heading: "Receptions and gatherings",
        paragraphs: [
          "Evening receptions, sangeet nights, and post-wedding gatherings deserve the same attention as daytime rituals. We cover entrances, speeches, and dance-floor energy with discreet positioning.",
        ],
      },
      {
        heading: "Milestones and family events",
        paragraphs: [
          "Birthdays, anniversaries, and other milestones are photographed with the same care we bring to weddings. Tell us about your guest count, venue, and timing so we can recommend coverage.",
        ],
      },
    ],
    relatedPaths: [sharedRelated.wedding, sharedRelated.video, sharedRelated.contact, sharedRelated.packages],
    portfolioPhotos: photosFromWorks(4),
    enquiryEventType: "Reception",
    enquiryService: "Photography",
  },
];

export function marketingServiceBySlug(slug: string) {
  return marketingServicePages.find((page) => page.slug === slug);
}