"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminNotificationBell } from "../../components/panel/admin-notifications";
import { PortalProvider, usePortalContext } from "../../components/panel/portal";

const links = [
  ["Overview", "/admin"],
  ["Create Client Gallery", "/admin/create-gallery"],
  ["Manage Clients", "/admin/manage-clients"],
  ["Clients", "/admin/clients"],
  ["Deleted records", "/admin/client-records"],
  ["Enquiries", "/admin/enquiries"],
  ["Packages", "/admin/packages"],
  ["Calendar", "/admin/calendar"],
  ["Albums", "/admin/albums"],
];

function Frame({ children }: { children: React.ReactNode }) {
  const portal = usePortalContext();
  const pathname = usePathname();
  const router = useRouter();
  const [galleryAlerts, setGalleryAlerts] = useState(0);

  useEffect(() => {
    if (!portal.session) return;
    portal
      .call("/api/admin/manage-clients")
      .then((data) => {
        const payload = data as { unseenCompletions?: number };
        if (!Array.isArray(data)) setGalleryAlerts(Number(payload.unseenCompletions ?? 0));
      })
      .catch(() => undefined);
  }, [portal.session, portal.call, pathname]);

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
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
              {label}
              {href === "/admin/manage-clients" && galleryAlerts > 0 && <span className="nav-badge" aria-hidden />}
            </Link>
          ))}
        </nav>
        <button onClick={() => portal.logout().then(() => router.replace("/admin/login"))}>Log out</button>
      </aside>
      <div className="panel-main">
        <div className="panel-topbar">
          <AdminNotificationBell />
        </div>
        {children}
      </div>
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
