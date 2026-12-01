"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ClientNotificationBell } from "../../components/panel/client-notifications";
import { PortalProvider, usePortalContext } from "../../components/panel/portal";

function Frame({ children }: { children: React.ReactNode }) {
  const portal = usePortalContext();
  const router = useRouter();

  useEffect(() => {
    if (portal.ready && !portal.session) router.replace("/client/login");
  }, [portal.ready, portal.session, router]);

  if (!portal.session) {
    return (
      <>
        <p className="panel panel-status">Opening your gallery…</p>
        <div hidden>{children}</div>
      </>
    );
  }

  return (
    <div className="panel">
      <header className="client-top client-top--with-nav">
        <Link className="panel-brand" href="/client" style={{ color: "#181818" }}>Dusk & Dawn<span>Client gallery</span></Link>
        <nav className="client-nav">
          <Link href="/client">Galleries</Link>
          <Link href="/client/albums">Albums</Link>
        </nav>
        <ClientNotificationBell />
        <button className="panel-button-quiet" onClick={() => portal.logout().then(() => router.replace("/client/login"))}>Log out</button>
      </header>
      <main className="panel-main">{children}</main>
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
