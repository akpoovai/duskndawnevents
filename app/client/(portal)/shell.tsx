"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { clearClientSignedOut, clientSignedOut, markClientSignedOut } from "../client-history";
import { ClientNotificationBell } from "../../components/panel/client-notifications";
import { PortalProvider, usePortalContext } from "../../components/panel/portal";
import { SESSION_REVOCATION_FAILED } from "../../lib/session-revocation";

function leaveProtectedClientPage() {
  if (window.location.pathname === "/client/login") return;
  document.documentElement.style.visibility = "hidden";
  window.location.replace("/client/login");
}

function Frame({ children }: { children: React.ReactNode }) {
  const portal = usePortalContext();
  const pathname = usePathname();
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const [compactNav, setCompactNav] = useState(false);

  useEffect(() => {
    if (clientSignedOut() || (portal.ready && !portal.session)) leaveProtectedClientPage();
  }, [portal.ready, portal.session]);

  useEffect(() => {
    if (!portal.session?.passwordChangeRequired) return;
    if (pathname === "/client/change-password" || pathname.startsWith("/client/change-password/")) return;
    window.location.replace("/client/change-password");
  }, [portal.session, pathname]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && clientSignedOut()) leaveProtectedClientPage();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setCompactNav(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = navOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [navOpen]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  async function logOut() {
    if (leaving) return;
    setLeaving(true);
    setLogoutError("");
    markClientSignedOut();
    try {
      await portal.logout();
      window.location.replace("/client/login");
    } catch (reason) {
      clearClientSignedOut();
      setLogoutError(
        reason instanceof Error && reason.message === SESSION_REVOCATION_FAILED ? reason.message : SESSION_REVOCATION_FAILED,
      );
      setLeaving(false);
    }
  }

  if (!portal.session) {
    return (
      <>
        <p className="panel panel-status">Opening your gallery…</p>
        <div hidden>{children}</div>
      </>
    );
  }

  return (
    <div className={`panel client-portal${navOpen ? " is-nav-open" : ""}`}>
      <header className="client-mobile-bar safe-x">
        <button
          type="button"
          className="panel-menu-toggle"
          aria-expanded={navOpen}
          aria-controls="client-portal-drawer"
          aria-label={navOpen ? "Close menu" : "Open menu"}
          onClick={() => setNavOpen((value) => !value)}
        >
          <span />
          <span />
          <span />
        </button>
        <Link className="client-mobile-brand" href="/client" onClick={() => setNavOpen(false)}>
          Dusk & Dawn
          <span>Client gallery</span>
        </Link>
        <ClientNotificationBell />
      </header>
      {navOpen ? (
        <button type="button" className="panel-drawer-scrim" aria-label="Close menu" onClick={() => setNavOpen(false)} />
      ) : null}
      <aside
        id="client-portal-drawer"
        className="client-drawer"
        aria-hidden={compactNav && !navOpen ? true : undefined}
      >
        <div className="client-drawer-head">
          <p className="client-drawer-kicker">Your portal</p>
          <button type="button" className="panel-side-close" aria-label="Close menu" onClick={() => setNavOpen(false)}>
            ×
          </button>
        </div>
        <nav className="client-drawer-nav" aria-label="Client">
          <Link
            href="/client"
            aria-current={pathname === "/client" || pathname.startsWith("/client/events") ? "page" : undefined}
            onClick={() => setNavOpen(false)}
          >
            Galleries
          </Link>
          <Link
            href="/client/albums"
            aria-current={pathname.startsWith("/client/albums") ? "page" : undefined}
            onClick={() => setNavOpen(false)}
          >
            Albums
          </Link>
          <Link
            href="/client/selected-photos"
            aria-current={pathname.startsWith("/client/selected-photos") ? "page" : undefined}
            onClick={() => setNavOpen(false)}
          >
            Selected Photos
          </Link>
        </nav>
        <button className="client-logout client-logout--drawer" type="button" onClick={logOut} disabled={leaving}>
          Log out
        </button>
      </aside>
      <header className="client-top client-top--with-nav">
        <Link className="panel-brand" href="/client">
          Dusk & Dawn
          <span>Client gallery</span>
        </Link>
        <div className="client-top-tools">
          <nav className="client-nav" aria-label="Client">
            <Link href="/client" aria-current={pathname === "/client" || pathname.startsWith("/client/events") ? "page" : undefined}>
              Galleries
            </Link>
            <Link href="/client/albums" aria-current={pathname.startsWith("/client/albums") ? "page" : undefined}>
              Albums
            </Link>
            <Link href="/client/selected-photos" aria-current={pathname.startsWith("/client/selected-photos") ? "page" : undefined}>
              Selected Photos
            </Link>
          </nav>
          <ClientNotificationBell />
          <button className="client-logout" type="button" onClick={logOut} disabled={leaving}>
            Log out
          </button>
        </div>
      </header>
      <main className="panel-main">
        {logoutError ? <p className="panel-error" role="alert">{logoutError}</p> : null}
        {children}
      </main>
    </div>
  );
}

export function ClientShell({ children }: { children: React.ReactNode }) {
  return (
    <PortalProvider role="client">
      <Frame>{children}</Frame>
    </PortalProvider>
  );
}
