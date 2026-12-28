"use client";

import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getPortalAuth } from "../../lib/firebase";
import { SESSION_REVOCATION_FAILED } from "../../lib/session-revocation";

export type PortalSession = {
  uid: string;
  email: string;
  role: "owner" | "staff" | "client";
  name: string;
  status: "active";
  passwordChangeRequired?: boolean;
};

function sessionMatches(area: "staff" | "client", role: unknown) {
  if (area === "client") return role === "client";
  return role === "staff" || role === "owner";
}

type PortalValue = {
  ready: boolean;
  session: PortalSession | null;
  user: User | null;
  call: (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;
  logout: () => Promise<void>;
};

const PortalContext = createContext<PortalValue | null>(null);

export function PortalProvider({ role, children }: { role: "staff" | "client"; children: React.ReactNode }) {
  const portal = usePortal(role);
  return <PortalContext.Provider value={portal}>{children}</PortalContext.Provider>;
}

export function usePortalContext() {
  const value = useContext(PortalContext);
  if (!value) throw new Error("Portal is unavailable.");
  return value;
}

export function usePortal(role: "staff" | "client"): PortalValue {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<PortalSession | null | undefined>(undefined);

  useEffect(() => {
    const portalAuth = getPortalAuth(role);
    return onAuthStateChanged(portalAuth, async (next) => {
      setUser(next);
      if (!next) {
        setSession(null);
        return;
      }
      try {
        const token = await next.getIdToken();
        const response = await fetch("/api/session", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !sessionMatches(role, data.role)) {
          if (data.role && !sessionMatches(role, data.role)) await signOut(portalAuth);
          setSession(null);
        } else setSession(data);
      } catch {
        setSession(null);
      }
    });
  }, [role]);

  const call = useCallback(
    async (path: string, init?: RequestInit) => {
      if (!user) throw new Error("Sign in required.");
      const token = await user.getIdToken();
      const response = await fetch(path, {
        ...init,
        cache: "no-store",
        headers: {
          ...(init?.body ? { "content-type": "application/json" } : {}),
          authorization: `Bearer ${token}`,
          ...init?.headers,
        },
      });
      const text = await response.text();
      let data: unknown = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error("Request failed.");
        }
      } else if (response.ok) {
        data = [];
      }
      if (!response.ok) {
        const message =
          data && typeof data === "object" && "error" in data ? String((data as { error?: unknown }).error ?? "") : "";
        throw new Error(message || "Request failed.");
      }
      return (Array.isArray(data) ? data : data && typeof data === "object" ? data : {}) as Record<string, unknown>;
    },
    [user],
  );

  const logout = useCallback(
    async () => {
        if (!user) throw new Error(SESSION_REVOCATION_FAILED);
        let token = "";
        try {
          token = await user.getIdToken();
        } catch {
          throw new Error(SESSION_REVOCATION_FAILED);
        }
        let response: Response;
        try {
          response = await fetch("/api/session/logout", {
            method: "POST",
            cache: "no-store",
            headers: { authorization: `Bearer ${token}` },
          });
        } catch {
          throw new Error(SESSION_REVOCATION_FAILED);
        }
        if (response.status === 401) {
          await signOut(getPortalAuth(role));
          return;
        }
        const data = (await response.json().catch(() => null)) as { revoked?: unknown } | null;
        if (!response.ok || data?.revoked !== true) throw new Error(SESSION_REVOCATION_FAILED);
        await signOut(getPortalAuth(role));
      },
    [user, role],
  );

  return useMemo(
    () => ({
      ready: session !== undefined,
      session: session ?? null,
      user,
      call,
      logout,
    }),
    [session, user, call, logout],
  );
}

export async function signInPortal(email: string, password: string, role: "staff" | "client") {
  let credential;
  try {
    credential = await signInWithEmailAndPassword(getPortalAuth(role), email, password);
  } catch {
    throw new Error("The email or password is incorrect.");
  }
  const token = await credential.user.getIdToken();
  const response = await fetch("/api/session", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  const data = await response.json();
  if (!response.ok || !sessionMatches(role, data.role)) {
    await signOut(getPortalAuth(role));
    throw new Error(data.role && !sessionMatches(role, data.role) ? "This account does not have access here." : data.error || "Sign in failed.");
  }
  return data as PortalSession;
}
