import { FloatingContact } from "../components/floating-contact";
import { SiteFooter } from "../components/home-sections";
import { SiteHeader } from "../components/site-header";
import "../home.css";
import "../pages.css";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="site">
      <SiteHeader />
      {children}
      <SiteFooter />
      <FloatingContact />
    </div>
  );
}
