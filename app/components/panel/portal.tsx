"use client";

import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { auth } from "../../lib/firebase";

export type PortalSession = {
  uid: string;
  email: string;
  role: "staff" | "client";
  name: string;
  status: "active";
};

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
    return onAuthStateChanged(auth, async (next) => {
      setUser(next);
      if (!next) {
        setSession(null);
        return;
      }
      try {
        const token = await next.getIdToken();
        const response = await fetch("/api/session", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
        const data = await response.json();
        if (!response.ok || data.role !== role) {
          if (data.role && data.role !== role) await signOut(auth);
          setSession(null);
        } else setSession(data);
      } catch {
        setSession(null);
      }
    });
  }, [role]);

  return useMemo(
    () => ({
      ready: session !== undefined,
      session: session ?? null,
      user,
      async call(path: string, init?: RequestInit) {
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
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Request failed.");
        return data;
      },
      logout: () => signOut(auth),
    }),
    [session, user],
  );
}

export async function signInPortal(email: string, password: string, role: "staff" | "client") {
  let credential;
  try {
    credential = await signInWithEmailAndPassword(auth, email, password);
  } catch {
    throw new Error("The email or password is incorrect.");
  }
  const token = await credential.user.getIdToken();
  const response = await fetch("/api/session", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  const data = await response.json();
  if (!response.ok || data.role !== role) {
    await signOut(auth);
    throw new Error(data.role && data.role !== role ? "This account does not have access here." : data.error || "Sign in failed.");
  }
  return data as PortalSession;
}
