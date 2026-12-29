import {
  AboutSection,
  InstagramSection,
  TestimonialsSection,
  WorksSection,
} from "../components/home-sections";
import { HeroSlider } from "../components/hero-slider";
import { SeoCoverageSection, SeoServicesSection, SeoWhySection } from "../components/seo-home-sections";
import { pageMetadata } from "../lib/seo/metadata";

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
        <SeoServicesSection />
        <WorksSection showCta />
        <SeoCoverageSection />
        <SeoWhySection />
        <TestimonialsSection />
      </main>
      <InstagramSection />
    </>
  );
}
