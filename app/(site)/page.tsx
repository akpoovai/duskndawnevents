import dynamic from "next/dynamic";
import { AboutSection, InstagramSection, WorksSection } from "../components/home-sections";
import { HeroSlider } from "../components/hero-slider";
import { pageMetadata } from "../lib/seo/metadata";

const TestimonialsSection = dynamic(
  () => import("../components/home-sections").then((mod) => ({ default: mod.TestimonialsSection })),
  { loading: () => null },
);

export const metadata = pageMetadata({
  title: "Dusk & Dawn Events | Wedding Photography & Cinematic Films India",
  description:
    "Capturing timeless wedding moments through candid photography, cinematic wedding films, pre-wedding shoots and engagement photography across India. Explore our work and enquire.",
  path: "/",
});

export default function Home() {
  return (
    <>
      <main className="home">
        <HeroSlider />
        <AboutSection />
        <WorksSection showCta />
        <TestimonialsSection />
      </main>
      <InstagramSection />
    </>
  );
}
