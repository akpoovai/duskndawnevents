import type { Metadata } from "next";
import { Cormorant_Garamond, Lato, Spectral } from "next/font/google";
import { FloatingContact } from "./components/floating-contact";
import { SiteFooter } from "./components/home-sections";
import { SiteHeader } from "./components/site-header";
import "./globals.css";
import "./home.css";
import "./pages.css";

const display = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400"],
  variable: "--font-display",
  display: "swap",
});

const spectral = Spectral({
  subsets: ["latin"],
  weight: ["200", "300", "400"],
  style: ["normal", "italic"],
  variable: "--font-spectral",
  display: "swap",
});

const lato = Lato({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-lato",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Santa Antonio Photography",
  description:
    "Premium wedding photographer. Lasting memories through breathtaking, soulful imagery.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${spectral.variable} ${lato.variable} h-full antialiased`}>
      <body className="min-h-full">
        <div className="site">
          <SiteHeader />
          {children}
          <SiteFooter />
          <FloatingContact />
        </div>
      </body>
    </html>
  );
}
