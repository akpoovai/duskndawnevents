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

  useEffect(() => {
    if (clientSignedOut() || (portal.ready && !portal.session)) leaveProtectedClientPage();
  }, [portal.ready, portal.session]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && clientSignedOut()) leaveProtectedClientPage();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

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
    <div className="panel client-portal">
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
