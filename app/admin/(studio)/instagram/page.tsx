"use client";

import { useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

export default function InstagramConnectionPage() {
  const { call, session } = usePortalContext();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function connect() {
    if (!session || pending) return;
    setError("");
    setPending(true);
    try {
      const data = await call("/api/instagram/login", { method: "POST" });
      const url = typeof data.url === "string" ? data.url : "";
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.hostname !== "www.instagram.com" || parsed.pathname !== "/oauth/authorize") {
        throw new Error("Instagram could not be opened.");
      }
      window.location.assign(parsed.toString());
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Instagram could not be opened.");
      setPending(false);
    }
  }

  if (!session) return null;

  return (
    <section className="panel-section" aria-labelledby="instagram-connect-heading">
      <p className="panel-kicker">Studio</p>
      <h1 id="instagram-connect-heading">Instagram</h1>
      <p>Connect @duskndawnevents. Credentials stay on the server.</p>
      <button className="panel-button" type="button" onClick={connect} disabled={pending}>
        {pending ? "Opening Instagram…" : "Connect Instagram"}
      </button>
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
