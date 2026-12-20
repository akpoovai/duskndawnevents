"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { signInPortal } from "../../components/panel/portal";
import { getClientAuth } from "../../lib/firebase";
import { clearClientSignedOut, clientSignedOut } from "../client-history";
import "./login.css";

export default function ClientLoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const onBackRef = useRef<((event: PopStateEvent) => void) | null>(null);

  useEffect(() => {
    if (!clientSignedOut()) return;
    const state = window.history.state as { __NA?: boolean; duskClientLogout?: number } | null;
    if (!state?.duskClientLogout) {
      const next = state?.__NA ? { ...state, duskClientLogout: 1 } : { duskClientLogout: 1 };
      window.history.pushState(next, "", window.location.href);
    }
    const onPop = (event: PopStateEvent) => {
      event.stopImmediatePropagation();
      window.location.replace("/");
    };
    onBackRef.current = onPop;
    window.addEventListener("popstate", onPop, true);
    return () => {
      window.removeEventListener("popstate", onPop, true);
      if (onBackRef.current === onPop) onBackRef.current = null;
    };
  }, []);

  function openGallery() {
    const onPop = onBackRef.current;
    if (onPop) window.removeEventListener("popstate", onPop, true);
    onBackRef.current = null;
    clearClientSignedOut();
    const state = window.history.state as { duskClientLogout?: number } | null;
    if (state?.duskClientLogout) {
      window.addEventListener(
        "popstate",
        (event) => {
          event.stopImmediatePropagation();
          window.location.replace("/client");
        },
        { capture: true, once: true },
      );
      window.history.back();
      return;
    }
    router.replace("/client");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await signInPortal(String(form.get("email") ?? ""), String(form.get("password") ?? ""), "client");
      openGallery();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign in failed.");
      setPending(false);
    }
  }

  return (
    <main className="client-login">
      <div className="client-login-frame">
        <h1 className="client-login-mark">Dusk & Dawn Events</h1>
        <form className="client-login-card" onSubmit={submit}>
          <div>
            <h2>Your Private Gallery</h2>
            <p className="client-login-lead">Sign in to view and manage your photographs.</p>
          </div>
          <label className="client-login-field">
            <span>Email Address</span>
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label className="client-login-field">
            <span>Password</span>
            <span className="client-login-password">
              <input
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
          </label>
          {error && <p className="client-login-error" role="alert">{error}</p>}
          <button className="client-login-submit" disabled={pending}>
            {pending ? "Signing in…" : "VIEW YOUR GALLERY"}
          </button>
          <button
            type="button"
            className="client-login-reset"
            onClick={async () => {
              const email = (document.querySelector('input[name="email"]') as HTMLInputElement | null)?.value;
              if (!email) {
                setError("Enter your email first.");
                return;
              }
              try {
                await sendPasswordResetEmail(getClientAuth(), email);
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
      </div>
    </main>
  );
}
