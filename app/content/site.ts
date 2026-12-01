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
};

export const logo = {
  src: "/images/l/white%20logo.png",
  alt: "Dusk & Dawn Events",
  monogram: "SA",
  name: "Santa Antonio",
  sub: "Photography",
};

export const hero = {
  headline: "Every Love Has a Story.",
  subtitle: "WE CAPTURE IT FOREVER",
  autoplayMs: 4000,
  transitionMs: 600,
};

export const slides: HeroSlide[] = [
  {
    src: "/images/client-hero/Hero-1.jpg",
    alt: "Bride in a blue silk sari beside carved stone pillars, with the groom in an orange shirt and white veshti",
    position: "center 42%",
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
  photos: PortfolioPhoto[];
}> = [
  { label: "Pre / Post Wedding", slug: "pre-post-wedding", photos: [] },
  { label: "Wedding", slug: "wedding", photos: [] },
  { label: "Bride", slug: "bride", photos: [] },
  { label: "Groom", slug: "groom", photos: [] },
  { label: "Couple", slug: "couple", photos: [] },
];

export const navLeft: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "About", href: "/about" },
];

export const navRight: NavItem[] = [
  {
    label: "Portfolio",
    href: "/portfolio",
    children: portfolioCategories.map((category) => ({
      label: category.label,
      href: `/portfolio/${category.slug}`,
    })),
  },
  { label: "Packages & Services", href: "/packages-and-services" },
  { label: "Contact", href: "/contact" },
];

/**
 * Official business number, digits only, no plus sign.
 * Example: "919876543210". Leave this empty until the number is supplied.
 * Phone and WhatsApp links are both built from this value.
 */
const phoneE164 = "";

const phoneLinks = phoneE164
  ? {
      phoneDisplay: `+${phoneE164}`,
      phoneHref: `tel:+${phoneE164}`,
      whatsappHref: `https://wa.me/${phoneE164}`,
    }
  : {
      phoneDisplay: "+00 000 000 0000",
      phoneHref: "tel:+10000000000",
      whatsappHref: "https://wa.me/10000000000",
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
  emailDisplay: "hello@santaantonio.photo",
  emailHref: "mailto:hello@santaantonio.photo",
};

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
};

const landscape = (): SelectedWorkFrame => ({ orientation: "landscape" });
const portrait = (): SelectedWorkFrame => ({ orientation: "portrait" });

export const selectedWorks: SelectedWorkFrame[] = [
  {
    orientation: "portrait",
    src: "/images/selected works img/a1.jpg",
    alt: "Bride in a gold saree and temple jewelry",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/44.jpg",
    alt: "Bride and groom in wedding garlands, foreheads touching under warm lights",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/DusknDawn-1222.jpg",
    alt: "Bride and groom standing together in a church aisle",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/8 copy.jpg",
    alt: "Couple in a blue saree and white veshti standing among flowering shrubs",
  },
  {
    orientation: "landscape",
    src: "/images/selected works img/DusknDawn-4020.jpg",
    alt: "Couple embracing on a tree-lined road",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/z5 (1).jpg",
    alt: "Couple walking out of a glass house toward a mountain pond",
  },
  landscape(),
  landscape(),
  {
    orientation: "portrait",
    src: "/images/selected works img/04 2.JPG",
    alt: "Bride in a green and purple saree, shown in two stacked portraits",
  },
  landscape(),
  {
    orientation: "portrait",
    src: "/images/selected works img/22.jpg",
    alt: "Couple in wedding garlands under an arch of warm lights",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/DND08418.jpg",
    alt: "Couple holding hands on a misty beach",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/1 (1).jpg",
    alt: "Couple seated on a stone wall beneath a temple tower",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/6 2.JPG",
    alt: "Groom fastening an anklet during a temple ceremony",
  },
  landscape(),
  {
    orientation: "portrait",
    src: "/images/selected works img/1 6.JPG",
    alt: "Couple standing together in front of a temple mandapam",
  },
  landscape(),
  {
    orientation: "portrait",
    src: "/images/selected works img/DusknDawn-1227.jpg",
    alt: "Bride and groom facing each other in a dark doorway",
  },
  {
    orientation: "portrait",
    src: "/images/selected works img/2 6.JPG",
    alt: "Bride and groom in a close portrait beneath reception lights",
  },
  landscape(),
  landscape(),
  landscape(),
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
  copyright: "Dusk & Dawn Events",
  privacy: { label: "Privacy Policy", href: "/privacy-policy" } satisfies NavLink,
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
