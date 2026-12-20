"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { markStaffSignedOut, clearStaffSignedOut, staffSignedOut } from "../staff-history";
import { AdminNotificationBell } from "../../components/panel/admin-notifications";
import { PortalProvider, usePortalContext } from "../../components/panel/portal";
import { SESSION_REVOCATION_FAILED } from "../../lib/session-revocation";

const links = [
  ["Create Client Gallery", "/admin/create-gallery", "gallery"],
  ["Manage Clients", "/admin/manage-clients", "manage"],
  ["Clients", "/admin/clients", "clients"],
  ["Client Records", "/admin/client-records", "records"],
  ["Enquiries", "/admin/enquiries", "enquiries"],
  ["Packages", "/admin/packages", "packages"],
  ["Albums", "/admin/albums", "albums"],
] as const;

function NavIcon({ name }: { name: (typeof links)[number][2] }) {
  const props = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "gallery") {
    return (
      <svg {...props}>
        <path d="M4 7.5h16v11H4z" />
        <path d="M8 7.5V5.5h8v2" />
      </svg>
    );
  }
  if (name === "manage") {
    return (
      <svg {...props}>
        <circle cx="9" cy="8" r="2.5" />
        <path d="M4.5 18.5v-1.2a4.5 4.5 0 0 1 9 0v1.2" />
        <path d="M16 8.5h4M18 6.5v4" />
      </svg>
    );
  }
  if (name === "clients") {
    return (
      <svg {...props}>
        <circle cx="9" cy="8" r="2.5" />
        <circle cx="16.5" cy="9" r="2" />
        <path d="M4.5 18.5v-1.2a4.5 4.5 0 0 1 9 0v1.2" />
        <path d="M14.5 18.5v-.8a3.4 3.4 0 0 1 5 0" />
      </svg>
    );
  }
  if (name === "records") {
    return (
      <svg {...props}>
        <path d="M5 7.5h14M9 7.5V5.5h6v2" />
        <path d="M6.5 7.5l.8 12h9.4l.8-12" />
      </svg>
    );
  }
  if (name === "enquiries") {
    return (
      <svg {...props}>
        <path d="M4.5 6.5h15v9h-8l-4 3v-3h-3z" />
      </svg>
    );
  }
  if (name === "packages") {
    return (
      <svg {...props}>
        <path d="M3.5 8.5 12 4.5l8.5 4-8.5 4z" />
        <path d="M3.5 8.5V16L12 20l8.5-4V8.5" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <rect x="4" y="4" width="7" height="16" />
      <rect x="13" y="4" width="7" height="16" />
    </svg>
  );
}

function leaveProtectedAdminPage() {
  if (window.location.pathname === "/admin/login") return;
  document.documentElement.style.visibility = "hidden";
  window.location.replace("/admin/login");
}

function Frame({ children }: { children: React.ReactNode }) {
  const portal = usePortalContext();
  const pathname = usePathname();
  const [galleryAlerts, setGalleryAlerts] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const loadedSessionRef = useRef("");

  useEffect(() => {
    if (!portal.session) {
      loadedSessionRef.current = "";
      return;
    }
    const onManageClients = pathname === "/admin/manage-clients" || pathname.startsWith("/admin/manage-clients/");
    if (loadedSessionRef.current === portal.session.uid && !onManageClients) return;
    loadedSessionRef.current = portal.session.uid;
    portal
      .call("/api/admin/manage-clients")
      .then((data) => {
        const payload = data as { unseenCompletions?: number };
        if (!Array.isArray(data)) setGalleryAlerts(Number(payload.unseenCompletions ?? 0));
      })
      .catch(() => undefined);
  }, [portal.session, portal.call, pathname]);

  useEffect(() => {
    if (staffSignedOut() || (portal.ready && !portal.session)) leaveProtectedAdminPage();
  }, [portal.ready, portal.session]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && staffSignedOut()) leaveProtectedAdminPage();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function logOut() {
    if (leaving) return;
    setLeaving(true);
    setLogoutError("");
    markStaffSignedOut();
    try {
      await portal.logout();
      window.location.replace("/admin/login");
    } catch (reason) {
      clearStaffSignedOut();
      setLogoutError(
        reason instanceof Error && reason.message === SESSION_REVOCATION_FAILED ? reason.message : SESSION_REVOCATION_FAILED,
      );
      setLeaving(false);
    }
  }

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
        <Link className="panel-brand" href="/admin/create-gallery">
          Dusk & Dawn Events
        </Link>
        <nav className="panel-nav" aria-label="Studio">
          {links.map(([label, href, icon]) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
              <NavIcon name={icon} />
              <span>{label}</span>
              {href === "/admin/manage-clients" && galleryAlerts > 0 && <span className="nav-badge" aria-hidden />}
            </Link>
          ))}
        </nav>
        <button type="button" onClick={logOut} disabled={leaving}>Log out</button>
      </aside>
      <div className="panel-main">
        <div className="panel-topbar">
          <AdminNotificationBell />
        </div>
        {logoutError ? <p className="panel-error" role="alert">{logoutError}</p> : null}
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
