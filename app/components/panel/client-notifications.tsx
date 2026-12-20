"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePortalContext } from "./portal";

type Row = {
  id: string;
  title: string;
  message: string;
  href: string;
  read: boolean;
  createdAt: number;
};

export function ClientNotificationBell() {
  const { call, session } = usePortalContext();
  const loadedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Row[]>([]);

  const load = useCallback(async () => {
    const data = await call("/api/client/notifications");
    setItems((data.items as Row[]) ?? []);
    setUnread(Number(data.unread ?? 0));
    loadedRef.current = true;
  }, [call]);

  useEffect(() => {
    if (!session) return;
    load().catch(() => undefined);
    const timer = window.setInterval(() => load().catch(() => undefined), 60_000);
    return () => window.clearInterval(timer);
  }, [session, load]);

  return (
    <div className="admin-notify client-notify">
      <button
        type="button"
        className="admin-notify-bell"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
          if (!open && !loadedRef.current) load().catch(() => undefined);
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M10.268 21a2 2 0 0 0 3.464 0" />
          <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
        </svg>
        {unread > 0 && <span className="admin-notify-badge">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="admin-notify-panel">
          <div className="admin-notify-head">
            <strong>Notifications</strong>
            <button type="button" className="panel-button-quiet" onClick={() => call("/api/client/notifications", { method: "POST" }).then(() => load())}>
              Mark all read
            </button>
          </div>
          <div className="admin-notify-list">
            {items.length === 0 && <p className="panel-status">No notifications yet.</p>}
            {items.map((row) => (
              <article key={row.id} className={`admin-notify-item${row.read ? " is-read" : ""}`}>
                <p>{row.title}</p>
                <p className="panel-kicker">{row.message}</p>
                <div className="admin-notify-actions">
                  <Link href={row.href} className="panel-button-quiet" onClick={() => setOpen(false)}>
                    Open
                  </Link>
                  {!row.read && (
                    <button
                      type="button"
                      className="panel-button-quiet"
                      onClick={() => call(`/api/client/notifications/${row.id}`, { method: "PATCH" }).then(() => load())}
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}