import {
  AboutSection,
  InstagramSection,
  TestimonialsSection,
  WorksSection,
} from "../components/home-sections";
import { HeroSlider } from "../components/hero-slider";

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
