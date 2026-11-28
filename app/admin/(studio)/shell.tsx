"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { PortalProvider, usePortalContext } from "../../components/panel/portal";

const links = [
  ["Overview", "/admin"],
  ["Create Client Gallery", "/admin/create-gallery"],
  ["Manage Clients", "/admin/manage-clients"],
  ["Client Records", "/admin/client-records"],
  ["Enquiries", "/admin/enquiries"],
  ["Packages", "/admin/packages"],
  ["Calendar", "/admin/calendar"],
];

function Frame({ children }: { children: React.ReactNode }) {
  const portal = usePortalContext();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (portal.ready && !portal.session) router.replace("/admin/login");
  }, [portal.ready, portal.session, router]);

  if (!portal.session) {
    return (
      <>
        <p className="panel panel-status">Loading the studio…</p>
        <div hidden>{children}</div>
      </>
    );
  }

  return (
    <div className="panel panel-shell">
      <aside className="panel-side">
        <Link className="panel-brand" href="/admin">Dusk & Dawn<span>Studio</span></Link>
        <nav className="panel-nav">
          {links.map(([label, href]) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
        <button onClick={() => portal.logout().then(() => router.replace("/admin/login"))}>Log out</button>
      </aside>
      <div className="panel-main">{children}</div>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <PortalProvider role="staff">
      <Frame>{children}</Frame>
    </PortalProvider>
  );
}
