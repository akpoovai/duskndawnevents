import { JsonLd } from "../components/json-ld";
import { FloatingContact } from "../components/floating-contact";
import { SiteFooter } from "../components/home-sections";
import { SiteHeader } from "../components/site-header";
import { organizationJsonLd, webSiteJsonLd } from "../lib/seo/json-ld";
import "../home.css";
import "../pages.css";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="site">
      <JsonLd data={[organizationJsonLd(), webSiteJsonLd()]} />
      <SiteHeader />
      {children}
      <SiteFooter />
      <FloatingContact />
    </div>
  );
}
