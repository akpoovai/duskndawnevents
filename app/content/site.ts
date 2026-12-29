/**
 * Homepage content.
 * Replace the copy, navigation, phone numbers, and image paths
 * when the client logo and photographs are ready.
 * To use an image logo, set `logo.src` (for example "/logo.svg").
 */

export type NavLink = {
  label: string;
  href: string;
};

export type NavItem = NavLink & {
  children?: NavLink[];
};

export type Photo = {
  src: string;
  alt: string;
};

export type HeroSlide = Photo & {
  position: string;
  positionMobile?: string;
};

export const logo = {
  src: "/images/l/logo-1920.png",
  width: 1920,
  height: 1280,
  alt: "Dusk & Dawn Events",
  monogram: "DD",
  name: "Dusk & Dawn",
  sub: "Events",
};

export const hero = {
  headline: "Wedding Photography & Cinematic Films Across India",
  subtitle: "Every love has a story — we capture it forever",
  autoplayMs: 4000,
  transitionMs: 600,
};

export const slides: HeroSlide[] = [
  {
    src: "/images/client-hero/hero-couple-beach.webp",
    alt: "Bride and groom holding hands on a misty beach",
    position: "58% 42%",
    positionMobile: "64% 40%",
  },
  {
    src: "/images/client-hero/Hero-2.jpg",
    alt: "Bride in a green and pink sari standing with the groom in a light embroidered sherwani",
    position: "center 42%",
  },
  {
    src: "/images/client-hero/Hero-3.jpg",
    alt: "Bride in a white sari and veil seated beside the groom in a black suit",
    position: "center 40%",
    positionMobile: "60% 40%",
  },
  {
    src: "/images/client-hero/Hero-4.jpg",
    alt: "Bride and groom with a bouquet in front of a terracotta building with arched windows",
    position: "center 62%",
  },
];

export type PortfolioPhoto = Photo & {
  width: number;
  height: number;
};

/**
 * Add photographs by pushing `{ src, alt, width, height }` into a category's
 * `photos` array. The first photograph is also used as that category's cover.
 */
export const portfolioCategories: Array<{
  label: string;
  slug: string;
  title: string;
  photos: PortfolioPhoto[];
}> = [
  {
    label: "Pre / Post Wedding",
    slug: "pre-post-wedding",
    title: "Before the Forever",
    photos: [
      {
        src: "/images/selected works img/DusknDawn-4020.jpg",
        alt: "Couple embracing on a tree-lined road",
        width: 6223,
        height: 4149,
      },
      {
        src: "/images/selected works img/z5 (1).jpg",
        alt: "Couple walking out of a glass house toward a mountain pond",
        width: 5625,
        height: 7030,
      },
      {
        src: "/images/Whydnd img/Whydnd1.jpg",
        alt: "Couple reading together in a white hammock",
        width: 5625,
        height: 7030,
      },
      {
        src: "/images/selected works img/DND08418.jpg",
        alt: "Couple holding hands on a misty beach",
        width: 4205,
        height: 6308,
      },
      {
        src: "/images/Whydnd img/Whydnd2.jpg",
        alt: "Couple sitting together on a misty beach",
        width: 4672,
        height: 7008,
      },
    ],
  },
  {
    label: "Wedding",
    slug: "wedding",
    title: "The Wedding Collection",
    photos: [
      {
        src: "/images/selected works img/44.jpg",
        alt: "Bride and groom in wedding garlands, foreheads touching under warm lights",
        width: 5625,
        height: 7030,
      },
      {
        src: "/images/selected works img/22.jpg",
        alt: "Couple in wedding garlands under an arch of warm lights",
        width: 5625,
        height: 7030,
      },
      {
        src: "/images/selected works img/DusknDawn-1222.jpg",
        alt: "Bride and groom standing together in a church aisle",
        width: 5304,
        height: 7952,
      },
      {
        src: "/images/selected works img/1 (1).jpg",
        alt: "Couple seated on a stone wall beneath a temple tower",
        width: 5625,
        height: 7030,
      },
      {
        src: "/images/selected works img/1 6.JPG",
        alt: "Couple standing together in front of a temple mandapam",
        width: 3375,
        height: 4219,
      },
      {
        src: "/images/selected works img/DusknDawn-1227.jpg",
        alt: "Bride and groom facing each other in a dark doorway",
        width: 4944,
        height: 7416,
      },
    ],
  },
  {
    label: "Bride",
    slug: "bride",
    title: "Her Moments",
    photos: [
      {
        src: "/images/selected works img/a1.jpg",
        alt: "Bride in a gold saree and temple jewelry",
        width: 5625,
        height: 7030,
      },
      {
        src: "/images/selected works img/04 2.JPG",
        alt: "Bride in a green and purple saree, shown in two stacked portraits",
        width: 3375,
        height: 4219,
      },
    ],
  },
  {
    label: "Groom",
    slug: "groom",
    title: "His Story",
    photos: [
      {
        src: "/images/selected works img/6 2.JPG",
        alt: "Groom fastening an anklet during a temple ceremony",
        width: 3375,
        height: 4219,
      },
    ],
  },
  {
    label: "Couple",
    slug: "couple",
    title: "Together, Always",
    photos: [
      {
        src: "/images/selected works img/8 copy.jpg",
        alt: "Couple in a blue saree and white veshti standing among flowering shrubs",
        width: 5625,
        height: 7030,
      },
      {
        src: "/images/selected works img/2 6.JPG",
        alt: "Bride and groom in a close portrait beneath reception lights",
        width: 3375,
        height: 4219,
      },
    ],
  },
];

export const navLeft: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "About", href: "/about" },
  {
    label: "Portfolio",
    href: "/portfolio",
    children: portfolioCategories.map((category) => ({
      label: category.label,
      href: `/portfolio/${category.slug}`,
    })),
  },
];

export const navRight: NavItem[] = [
  { label: "Packages & Services", href: "/packages-and-services" },
  { label: "Contact", href: "/contact" },
];

/** Official business number, digits only, no plus sign. */
const phoneE164 = "919344131116";

const phoneLinks = {
  phoneDisplay: "+91 93441 31116",
  phoneHref: "tel:+919344131116",
  whatsappHref: "https://wa.me/919344131116",
};

export const contact = {
  phoneE164,
  ...phoneLinks,
  instagramHandle: "@ DUSKNDAWNEVENTS",
  instagramHref: "https://www.instagram.com/duskndawnevents/",
  /** Leave empty to hide the footer icon. Do not guess a page. */
  facebookHref: "",
  /** Leave empty to hide the footer icon. Do not guess a channel. */
  youtubeChannelHref: "",
  gmailDisplay: "duskndawnevents@gmail.com",
  gmailHref: "mailto:duskndawnevents@gmail.com",
  studioAddressLines: [
    "51, South St,",
    "Vellai Kottai,",
    "Aruppukkottai,",
    "Tamil Nadu 626101",
  ],
  studioAddressQuery: "51, South St, Vellai Kottai, Aruppukkottai, Tamil Nadu 626101",
  businessHours: ["10:00 AM to 8:00 PM"],
};

export const studioMapEmbedSrc = `https://www.google.com/maps?q=${encodeURIComponent(contact.studioAddressQuery)}&z=16&output=embed`;
export const studioMapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.studioAddressQuery)}`;

/** Details for the privacy page. Leave a field empty until it is known. */
export const businessDetails = {
  name: "Dusk & Dawn Events",
  email: "",
  address: "",
};

export const about = {
  eyebrow: "Why Dusk & Dawn?",
  title: "Every Moment, A Story Worth Keeping",
  body: "At Dusk & Dawn Events, we capture the emotions, traditions, and unforgettable moments that make every celebration unique. Through thoughtful photography and cinematic wedding films, we turn your most meaningful memories into timeless stories. From the smallest details to the biggest moments, every frame is crafted with creativity, care, and a personal touch.",
  cta: "Learn more",
  href: "/about",
  photos: [
    {
      src: "/images/Whydnd img/Whydnd2.jpg",
      alt: "Couple sitting together on a misty beach",
      position: "center center",
    },
    {
      src: "/images/Whydnd img/Whydnd1.jpg",
      alt: "Couple reading together in a white hammock",
      position: "center center",
    },
  ] satisfies Array<Photo & { position: string }>,
};

export const works = {
  title: "Selected works",
  cta: "View portfolio",
  href: "/portfolio",
};

export type SelectedWorkFrame = {
  orientation: "landscape" | "portrait";
  src?: string;
  alt?: string;
  position?: string;
  width?: number;
  height?: number;
};

export const selectedWorks: SelectedWorkFrame[] = [
  {
    orientation: "portrait",
    src: "/images/selected works img/a1.jpg",
    alt: "Bride in a gold saree and temple jewelry",
    width: 5625,
    height: 7030,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/44.jpg",
    alt: "Bride and groom in wedding garlands, foreheads touching under warm lights",
    width: 5625,
    height: 7030,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/DusknDawn-1222.jpg",
    alt: "Bride and groom standing together in a church aisle",
    width: 5304,
    height: 7952,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/8 copy.jpg",
    alt: "Couple in a blue saree and white veshti standing among flowering shrubs",
    width: 5625,
    height: 7030,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/DusknDawn-4020.jpg",
    alt: "Couple embracing on a tree-lined road",
    width: 6223,
    height: 4149,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/z5 (1).jpg",
    alt: "Couple walking out of a glass house toward a mountain pond",
    width: 5625,
    height: 7030,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-01.webp.jpg",
    alt: "Bride holding a bouquet beside the groom in a dark garden",
    position: "center center",
    width: 7952,
    height: 5304,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-02.webp.jpg",
    alt: "Bride in a purple sari standing with the groom beside a tree-lined road",
    position: "62% center",
    width: 6000,
    height: 4000,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/04 2.JPG",
    alt: "Bride in a green and purple saree, shown in two stacked portraits",
    width: 3375,
    height: 4219,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-03.webp.jpg",
    alt: "Couple standing together beneath hanging red flowers and name boards",
    position: "center center",
    width: 6000,
    height: 4000,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/22.jpg",
    alt: "Couple in wedding garlands under an arch of warm lights",
    width: 5625,
    height: 7030,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/DND08418.jpg",
    alt: "Couple holding hands on a misty beach",
    width: 4205,
    height: 6308,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/1 (1).jpg",
    alt: "Couple seated on a stone wall beneath a temple tower",
    width: 5625,
    height: 7030,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/6 2.JPG",
    alt: "Groom fastening an anklet during a temple ceremony",
    width: 3375,
    height: 4219,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-04.webp.jpg",
    alt: "Bride and groom facing each other in front of a stone church arch",
    position: "center center",
    width: 6000,
    height: 4000,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/1 6.JPG",
    alt: "Couple standing together in front of a temple mandapam",
    width: 3375,
    height: 4219,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-05.webp.jpg",
    alt: "Groom in a navy suit and bride in a red sari standing on a misty beach",
    position: "center center",
    width: 7008,
    height: 4672,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/DusknDawn-1227.jpg",
    alt: "Bride and groom facing each other in a dark doorway",
    width: 4944,
    height: 7416,
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/2 6.JPG",
    alt: "Bride and groom in a close portrait beneath reception lights",
    width: 3375,
    height: 4219,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-06.webp.jpg",
    alt: "Bride smiling from a car window toward the groom",
    position: "38% center",
    width: 7008,
    height: 4672,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-07.webp.jpg",
    alt: "Bride and groom embracing as guests throw flower petals",
    position: "center 42%",
    width: 7952,
    height: 5304,
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/gallery-08.webp.jpg",
    alt: "Couple holding white roses together on a beach",
    position: "center center",
    width: 7008,
    height: 4672,
  },
];

/** Illustrative copy for the layout. Replace `quotes` when real customer feedback is available. */
export const testimonials = {
  eyebrow: "Testimonials",
  quotes: [
    {
      quote:
        "Both of us go stiff if someone says smile. After a while we forgot the camera was there. The picture of Priya with her cousins, and one of me fixing my veshti, are the ones we keep forwarding.",
      names: "Karthik & Priya",
    },
    {
      quote:
        "Our relatives are many, and someone always gets left out. This time my athai, the children, and even my father — who will not stand for a photo — are all there. Nivetha’s parents have already framed the one near the entrance.",
      names: "Aravind & Nivetha",
    },
    {
      quote:
        "The muhurtham was over before I could look around. In the photographs we can see the thali, the nadaswaram, and my mother wiping her eyes behind Harini. I’m glad that was not missed.",
      names: "Vignesh & Harini",
    },
    {
      quote:
        "They told us earlier who would be with Keerthana and who would be on my side. On the morning we didn’t have to call and ask.",
      names: "Santhosh & Keerthana",
    },
    {
      quote:
        "We opened the album on a Sunday and stayed with it. It begins with Anitha getting ready, then the temple, then the two of us after the hall had emptied. It feels like the day, not a set of highlights.",
      names: "Praveen & Anitha",
    },
    {
      quote:
        "I asked them not to shoot me while I was eating. They did anyway. Swetha was right — that one is better than the posed photograph.",
      names: "Dinesh & Swetha",
    },
  ],
};

export const connect = {
  title: "Let’s Connect",
  lead: "I look forward to hearing from you and helping you create memories that will last a lifetime.",
  cta: "Get in touch",
  href: contact.phoneHref,
  image: {
    src: "/images/hero-2.jpg",
    alt: "",
  } satisfies Photo,
};

export const footer = {
  instagramLabel: "Follow US on instagram",
  instagramHeading: "Follow Our Journey",
  instagramDescription:
    "Discover the beautiful stories, genuine emotions and unforgettable moments we capture. Follow us on Instagram for more.",
  copyright: "Dusk & Dawn Events",
  policies: [
    { label: "Privacy Policy", href: "/privacy-policy" },
    { label: "Terms & Conditions", href: "/terms-and-conditions" },
    { label: "Cancellation & Refund Policy", href: "/cancellation-refund-policy" },
    { label: "Client Consent", href: "/client-consent" },
  ] satisfies NavLink[],
  /**
   * Local wedding photographs for the footer gallery.
   * Shown when Instagram is not connected, and used to fill any empty slots.
   * Add a new line here after uploading a photograph. Keep the filename exactly as it appears in public/images.
   */
  instagramPhotos: [
    { src: "/images/selected works img/a1.jpg", alt: "Bride in a gold silk sari and temple jewellery" },
    { src: "/images/selected works img/DusknDawn-1222.jpg", alt: "Bride and groom standing together in a church" },
    { src: "/images/selected works img/8 copy.jpg", alt: "Couple in a blue sari and white veshti beside flowering shrubs" },
    { src: "/images/selected works img/22.jpg", alt: "Couple wearing floral garlands beneath a lighted wedding arch" },
    { src: "/images/selected works img/DND08418.jpg", alt: "Couple holding hands on the beach" },
    { src: "/images/selected works img/DusknDawn-1227.jpg", alt: "Bride with a bouquet and groom standing in a doorway" },
  ] satisfies Photo[],
};
