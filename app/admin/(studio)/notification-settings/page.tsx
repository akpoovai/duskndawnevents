"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type Settings = {
  adminEmail: string;
  adminWhatsApp: string;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
};

export default function NotificationSettingsPage() {
  const { call, session } = usePortalContext();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const data = await call("/api/admin/notification-settings");
    setSettings(data as unknown as Settings);
  }, [call]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || session?.role !== "owner") return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const updated = await call("/api/admin/notification-settings", {
        method: "PATCH",
        body: JSON.stringify({
          adminEmail: String(form.get("adminEmail") ?? ""),
          adminWhatsApp: String(form.get("adminWhatsApp") ?? ""),
          emailEnabled: form.get("emailEnabled") === "on",
          whatsappEnabled: form.get("whatsappEnabled") === "on",
        }),
      });
      setSettings(updated as unknown as Settings);
      setMessage("Notification settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  }

  if (session && session.role !== "owner") {
    return <p className="panel-error">Only the studio owner can change notification settings.</p>;
  }

  if (!settings) {
    return <p className="panel-status">Loading notification settings…</p>;
  }

  return (
    <div className="panel-section" style={{ maxWidth: 560 }}>
      <p className="panel-kicker">Studio</p>
      <h1>Notification settings</h1>
      <p className="panel-status">
        Configure where admin email and WhatsApp alerts are delivered. Client contact details come from each client profile when you create
        a gallery.
      </p>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      <form className="workflow-grid" onSubmit={save}>
        <label className="workflow-field workflow-span">
          <span>Admin notification email</span>
          <input name="adminEmail" type="email" defaultValue={settings.adminEmail} placeholder="studio@example.com" />
        </label>
        <label className="workflow-field workflow-span">
          <span>Admin WhatsApp number</span>
          <input name="adminWhatsApp" type="tel" defaultValue={settings.adminWhatsApp} placeholder="+91…" />
        </label>
        <label className="workflow-field">
          <span>
            <input name="emailEnabled" type="checkbox" defaultChecked={settings.emailEnabled} /> Enable email notifications
          </span>
        </label>
        <label className="workflow-field">
          <span>
            <input name="whatsappEnabled" type="checkbox" defaultChecked={settings.whatsappEnabled} /> Enable WhatsApp notifications
          </span>
        </label>
        <button type="submit" className="workflow-submit workflow-span panel-button" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </form>
      <p className="panel-kicker panel-kicker--muted" style={{ marginTop: 24 }}>
        Email uses Resend (<code>RESEND_API_KEY</code>, <code>NOTIFICATION_EMAIL_FROM</code>). WhatsApp uses Meta Cloud API (
        <code>WHATSAPP_PHONE_NUMBER_ID</code>, <code>WHATSAPP_ACCESS_TOKEN</code>). Set <code>PUBLIC_SITE_URL</code> for correct portal
        links in production.
      </p>
    </div>
  );
}