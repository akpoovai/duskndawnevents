"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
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

function notificationHref(href: string | undefined) {
  if (!href || !href.startsWith("/admin") || href.startsWith("/admin/calendar")) return "";
  return href;
}

function formatCreated(value: number) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { label: "", iso: undefined };
  return { label: date.toLocaleString(), iso: date.toISOString() };
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10.268 21a2 2 0 0 0 3.464 0" />
      <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
    </svg>
  );
}

export function AdminNotificationBell() {
  const { call, session } = usePortalContext();
  const rootRef = useRef<HTMLDivElement>(null);
  const loadedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationRow[]>([]);

  const load = useCallback(async () => {
    const data = await call("/api/admin/notifications");
    setItems((data.items as NotificationRow[]) ?? []);
    setUnread(Number(data.unread ?? 0));
    loadedRef.current = true;
  }, [call]);

  useEffect(() => {
    if (!session) return;
    load().catch(() => undefined);
    const timer = window.setInterval(() => {
      load().catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [session, load]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="admin-notify" ref={rootRef}>
      <button
        type="button"
        className="admin-notify-bell"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((value) => !value);
          if (!open && !loadedRef.current) load().catch(() => undefined);
        }}
      >
        <BellIcon />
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
            {items.map((row) => {
              const href = notificationHref(row.href);
              const created = formatCreated(row.createdAt);
              const body = (
                <>
                  <strong>{row.title}</strong>
                  <p>{row.message || row.date}</p>
                  {created.label ? <time dateTime={created.iso}>{created.label}</time> : null}
                </>
              );
              return (
                <article key={row.id} className={row.read ? "admin-notify-item is-read" : "admin-notify-item"}>
                  {href ? (
                    <Link className="admin-notify-link" href={href} onClick={() => setOpen(false)}>
                      {body}
                    </Link>
                  ) : (
                    <div className="admin-notify-copy">{body}</div>
                  )}
                  {!row.read ? (
                    <button
                      type="button"
                      className="admin-notify-read"
                      onClick={() =>
                        call(`/api/admin/notifications/${row.id}`, { method: "PATCH" }).then(() => load())
                      }
                    >
                      Read
                    </button>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}