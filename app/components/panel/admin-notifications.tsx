"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePortalContext } from "./portal";

type NotificationRow = {
  id: string;
  reminderId: string;
  title: string;
  message: string;
  date: string;
  notifyAt: number;
  read: boolean;
  createdAt: number;
  href?: string;
};

export function AdminNotificationBell() {
  const { call, session } = usePortalContext();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationRow[]>([]);

  const load = useCallback(async () => {
    const data = await call("/api/admin/notifications");
    setItems((data.items as NotificationRow[]) ?? []);
    setUnread(Number(data.unread ?? 0));
  }, [call]);

  useEffect(() => {
    if (!session) return;
    load().catch(() => undefined);
    const timer = window.setInterval(() => {
      load().catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [session, load]);

  return (
    <div className="admin-notify">
      <button
        type="button"
        className="admin-notify-bell"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
          if (!open) load().catch(() => undefined);
        }}
      >
        ♦
        {unread > 0 ? <span className="admin-notify-badge">{unread > 9 ? "9+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="admin-notify-panel" role="dialog" aria-label="Notification center">
          <div className="admin-notify-head">
            <strong>Notifications</strong>
            <button
              type="button"
              className="panel-button-quiet"
              onClick={() => call("/api/admin/notifications", { method: "POST" }).then(() => load())}
            >
              Mark all read
            </button>
          </div>
          <div className="admin-notify-list">
            {items.length === 0 && <p className="panel-status">No notifications yet.</p>}
            {items.map((row) => (
              <article key={row.id} className={row.read ? "admin-notify-item is-read" : "admin-notify-item"}>
                <div>
                  <strong>{row.title}</strong>
                  <p>{row.message || row.date}</p>
                  <span className="panel-kicker">{new Date(row.createdAt).toLocaleString()}</span>
                </div>
                <div className="admin-notify-actions">
                  <Link
                    className="panel-button-quiet"
                    href={
                      row.href && row.href.startsWith("/admin")
                        ? row.href
                        : `/admin/calendar?date=${encodeURIComponent(row.date)}&reminder=${encodeURIComponent(row.reminderId)}`
                    }
                    onClick={() => setOpen(false)}
                  >
                    Open
                  </Link>
                  {!row.read ? (
                    <button
                      type="button"
                      className="panel-button-quiet"
                      onClick={() =>
                        call(`/api/admin/notifications/${row.id}`, { method: "PATCH" }).then(() => load())
                      }
                    >
                      Read
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}