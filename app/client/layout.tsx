import type { Metadata } from "next";
import { privateRouteMetadata } from "../lib/seo/metadata";

export const metadata: Metadata = privateRouteMetadata;

export default function ClientRootLayout({ children }: LayoutProps<"/client">) {
  return children;
}