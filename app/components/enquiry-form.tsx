"use client";

import { useState } from "react";

const fields: Array<{
  name: string;
  label: string;
  placeholder: string;
  type?: string;
  multiline?: boolean;
  required?: boolean;
}> = [
  { name: "name", label: "Name", placeholder: "Your name", required: true },
  { name: "phone", label: "Phone", placeholder: "Your phone number", required: true },
  { name: "email", label: "Email address", placeholder: "Your email address", type: "email", required: true },
  { name: "eventType", label: "Event type", placeholder: "Wedding, reception, engagement…" },
  { name: "eventDate", label: "Event date", placeholder: "YYYY-MM-DD", type: "date" },
  { name: "location", label: "Location", placeholder: "City or area" },
  { name: "venue", label: "Venue", placeholder: "Venue name" },
  { name: "budget", label: "Budget", placeholder: "Approximate budget" },
  { name: "packageInterest", label: "Package interest", placeholder: "Package or coverage you have in mind" },
  { name: "photography", label: "Photography", placeholder: "Coverage you need" },
  { name: "videography", label: "Videography", placeholder: "Films or highlights" },
  { name: "services", label: "Additional services", placeholder: "Drone, album, pre-wedding…" },
  { name: "message", label: "Message", placeholder: "Tell us about the celebration", multiline: true, required: true },
];

export function EnquiryForm() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (sent) {
    return (
      <p className="reach-thanks" role="status">
        Thank you. Your enquiry is with the studio and we will be in touch shortly.
      </p>
    );
  }

  return (
    <form
      className="reach-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const form = new FormData(event.currentTarget);
        const body = Object.fromEntries(fields.map((field) => [field.name, String(form.get(field.name) ?? "")]));
        try {
          const response = await fetch("/api/enquiries", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Could not send your message.");
          setSent(true);
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Could not send your message.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {fields.map((field) => (
        <label key={field.name} className="reach-field">
          <span>
            {field.label} {field.required && <abbr title="required">*</abbr>}
          </span>
          {field.multiline ? (
            <textarea name={field.name} required={field.required} placeholder={field.placeholder} rows={4} />
          ) : (
            <input name={field.name} type={field.type ?? "text"} required={field.required} placeholder={field.placeholder} />
          )}
        </label>
      ))}
      {error && <p className="panel-error">{error}</p>}
      <button className="story-pill" type="submit" disabled={busy}>
        {busy ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}