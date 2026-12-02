"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { signInPortal } from "../../components/panel/portal";
import { clearStaffSignedOut, staffSignedOut } from "../staff-history";
import "./login.css";

export default function AdminLoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const onBackRef = useRef<((event: PopStateEvent) => void) | null>(null);

  useEffect(() => {
    if (!staffSignedOut()) return;
    const state = window.history.state as { __NA?: boolean; duskStaffLogout?: number } | null;
    if (!state?.duskStaffLogout) {
      const next = state?.__NA ? { ...state, duskStaffLogout: 1 } : { duskStaffLogout: 1 };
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

  function openStudio() {
    const onPop = onBackRef.current;
    if (onPop) window.removeEventListener("popstate", onPop, true);
    onBackRef.current = null;
    clearStaffSignedOut();
    const state = window.history.state as { duskStaffLogout?: number } | null;
    if (state?.duskStaffLogout) {
      window.addEventListener(
        "popstate",
        (event) => {
          event.stopImmediatePropagation();
          window.location.replace("/admin/create-gallery");
        },
        { capture: true, once: true },
      );
      window.history.back();
      return;
    }
    router.replace("/admin/create-gallery");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await signInPortal(String(form.get("email") ?? ""), String(form.get("password") ?? ""), "staff");
      openStudio();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign in failed.");
      setPending(false);
    }
  }

  return (
    <main className="staff-login">
      <div className="staff-login-frame">
        <h1 className="staff-login-mark">Dusk & Dawn Events</h1>
        <form className="staff-login-card" onSubmit={submit}>
          <div>
            <h2>Staff Login</h2>
            <p className="staff-login-lead">Sign in to access your workspace.</p>
          </div>
          <label className="staff-login-field">
            <span>Email Address</span>
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label className="staff-login-field">
            <span>Password</span>
            <span className="staff-login-password">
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
          {error && <p className="staff-login-error" role="alert">{error}</p>}
          <button className="staff-login-submit" disabled={pending}>
            {pending ? "Signing in…" : "SIGN IN"}
          </button>
        </form>
        <p className="staff-login-note">Authorised staff only</p>
      </div>
    </main>
  );
}
