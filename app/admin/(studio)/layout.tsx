import { Suspense } from "react";
import { AdminShell } from "./shell";
import "../../panel.css";
import "./studio-legacy.css";

export const instant = false;

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="panel panel-status">Loading the studio…</p>}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
