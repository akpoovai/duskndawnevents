"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { usePortalContext } from "../../../components/panel/portal";

export default function ClientChangePasswordPage() {
  const { call, session } = usePortalContext();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (session && !session.passwordChangeRequired) {
    router.replace("/client");
    return <p className="panel-status">Redirecting…</p>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use at least 8 characters for your new password.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await call("/api/client/account/password", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      window.location.replace("/client");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update your password.");
      setBusy(false);
    }
  }

  return (
    <div className="panel-section" style={{ maxWidth: 420 }}>
      <p className="panel-kicker">Secure your account</p>
      <h1>Set a new password</h1>
      <p className="panel-status">
        Your studio created this account with a temporary password. Choose a personal password before continuing to your galleries.
      </p>
      <form onSubmit={submit} className="workflow-grid">
        <label className="workflow-field workflow-span">
          <span>New password</span>
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <label className="workflow-field workflow-span">
          <span>Confirm password</span>
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </label>
        {error && <p className="panel-error workflow-span">{error}</p>}
        <button type="submit" className="panel-button workflow-span" disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </button>
      </form>
    </div>
  );
}