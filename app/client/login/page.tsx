"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { signInPortal } from "../../components/panel/portal";
import { auth } from "../../lib/firebase";
import "../../panel.css";

export default function ClientLoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await signInPortal(String(form.get("email") ?? ""), String(form.get("password") ?? ""), "client");
      router.replace("/client");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="panel panel-auth">
      <form className="panel-card" onSubmit={submit}>
        <p className="panel-kicker">Dusk & Dawn Events</p>
        <h1>Client login</h1>
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p className="panel-error">{error}</p>}
        <button className="panel-button" disabled={pending}>{pending ? "Signing in…" : "View your gallery"}</button>
        <button
          type="button"
          className="panel-button-quiet"
          onClick={async () => {
            const email = (document.querySelector('input[name="email"]') as HTMLInputElement | null)?.value;
            if (!email) {
              setError("Enter your email first.");
              return;
            }
            try {
              await sendPasswordResetEmail(auth, email);
              setError("");
              alert("Password reset email sent. Check your inbox.");
            } catch {
              setError("Could not send the reset email.");
            }
          }}
        >
          Forgot password
        </button>
      </form>
    </main>
  );
}
