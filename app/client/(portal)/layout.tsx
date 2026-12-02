import { Suspense } from "react";
import { ClientShell } from "./shell";
import "../../panel.css";
import "./portal.css";
import "./client-albums.css";

export const instant = false;

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="panel panel-status">Loading your gallery…</p>}>
      <ClientShell>{children}</ClientShell>
    </Suspense>
  );
}
