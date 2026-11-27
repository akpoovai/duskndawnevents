import { AdminShell } from "./shell";
import "../../panel.css";

export const instant = false;

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
