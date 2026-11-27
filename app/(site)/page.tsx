import {
  AboutSection,
  ConnectSection,
  TestimonialsSection,
  WorksSection,
} from "../components/home-sections";
import { HeroSlider } from "../components/hero-slider";

export default function Home() {
  return (
    <main>
      <HeroSlider />
      <AboutSection />
      <WorksSection showCta />
      <TestimonialsSection />
      <ConnectSection />
    </main>
  );
}
