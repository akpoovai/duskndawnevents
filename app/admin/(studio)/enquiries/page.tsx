"use client";

import { useEffect, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";

type Enquiry = {
  id: string;
  name: string;
  email: string;
  phone: string;
  eventType: string;
  eventDate: string;
  location: string;
  status: string;
  message: string;
  createdAt: number;
};

export default function EnquiriesPage() {
  const { call, session } = usePortalContext();
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [credentials, setCredentials] = useState<{ email: string; password: string; clientId: string; eventId: string } | null>(null);

  function load() {
    return call("/api/admin/enquiries").then((data) => setRows(data as unknown as Enquiry[]));
  }

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session]);

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Enquiries</p>
          <h1>Website leads</h1>
        </div>
      </header>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {credentials && (
        <section className="panel-section">
          <p>Converted. Client ID: {credentials.clientId}</p>
          <p>Email: {credentials.email}</p>
          <p>Temporary password: {credentials.password}</p>
          <button className="panel-button" onClick={() => navigator.clipboard.writeText(`Email: ${credentials.email}\nPassword: ${credentials.password}`)}>Copy credentials</button>
        </section>
      )}
      <div className="panel-list">
        {rows.length === 0 && <p className="panel-status">No enquiries yet.</p>}
        {rows.map((row) => (
          <article className="panel-section" key={row.id}>
            <strong>{row.name}</strong>
            <p>{row.email} · {row.phone}</p>
            <p>{row.eventType}{row.eventDate ? ` · ${row.eventDate}` : ""}{row.location ? ` · ${row.location}` : ""}</p>
            <p>{row.message}</p>
            <span className="tag">{row.status}</span>
            <div>
              {row.status !== "converted" && (
                <>
                  <button
                    className="panel-button-quiet"
                    onClick={() =>
                      call(`/api/admin/enquiries/${row.id}`, { method: "POST" })
                        .then((result) => {
                          setCredentials({
                            email: row.email,
                            password: String(result.temporaryPassword ?? ""),
                            clientId: String(result.clientId),
                            eventId: String(result.eventId),
                          });
                          setMessage("Enquiry converted to client and event.");
                          load();
                        })
                        .catch((reason) => setError(reason.message))
                    }
                  >
                    Convert to client
                  </button>
                  <button
                    className="panel-button-quiet"
                    onClick={() => call(`/api/admin/enquiries/${row.id}`, { method: "PATCH", body: JSON.stringify({ status: "contacted" }) }).then(() => load())}
                  >
                    Mark contacted
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}