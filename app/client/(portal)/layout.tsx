import { ClientShell } from "./shell";
import "../../panel.css";

export const instant = false;

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return <ClientShell>{children}</ClientShell>;
}
