"use client";

import { useEffect, useRef, useState } from "react";
import { PUBLIC_EVENT_TYPES, PUBLIC_SERVICES_INTERESTED } from "../content/enquiry-options";

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15;
}

export type EnquiryFormProps = {
  defaultEventType?: string;
  defaultServicesInterested?: string;
  defaultSourceService?: string;
};

export function EnquiryForm({ defaultEventType = "", defaultServicesInterested = "", defaultSourceService = "" }: EnquiryFormProps) {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [eventType, setEventType] = useState(defaultEventType);
  const [servicesInterestedIn, setServicesInterestedIn] = useState(defaultServicesInterested);
  const submitted = useRef(false);

  useEffect(() => {
    if (defaultEventType) setEventType(defaultEventType);
    if (defaultServicesInterested) setServicesInterestedIn(defaultServicesInterested);
  }, [defaultEventType, defaultServicesInterested]);

  if (sent) {
    return (
      <p className="reach-thanks" role="status">
        Thank you. Your enquiry has been received and we will be in touch shortly.
      </p>
    );
  }

  return (
    <form
      className="reach-form"
      method="post"
      action="/api/enquiries"
      autoComplete="on"
      onSubmit={async (event) => {
        event.preventDefault();
        if (submitted.current || busy) return;
        setBusy(true);
        setError("");
        const form = new FormData(event.currentTarget);
        const name = String(form.get("name") ?? "").trim();
        const phone = String(form.get("phone") ?? "").trim();
        const email = String(form.get("email") ?? "").trim();
        const honeypot = String(form.get("hp_leave_blank") ?? "");
        const venue = String(form.get("venue") ?? "").trim();
        const message = String(form.get("message") ?? "").trim();
        if (!name || !phone || !email || !eventType || !servicesInterestedIn || !venue || !message) {
          setError("Please fill in all required fields.");
          setBusy(false);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          setError("Please enter a valid email address.");
          setBusy(false);
          return;
        }
        if (!normalizePhone(phone)) {
          setError("Please enter a valid phone number.");
          setBusy(false);
          return;
        }
        const body = {
          name,
          phone,
          email,
          eventType,
          servicesInterestedIn,
          eventDate: String(form.get("eventDate") ?? "").trim(),
          venue,
          location: venue,
          message,
          sourceService: defaultSourceService || String(form.get("sourceService") ?? "").trim(),
          hp_leave_blank: honeypot,
        };
        try {
          submitted.current = true;
          const response = await fetch("/api/enquiries", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          const data = await response.json();
          if (!response.ok) {
            submitted.current = false;
            throw new Error(data.error || "Could not send your enquiry.");
          }
          if (!data?.id) {
            submitted.current = false;
            throw new Error("Could not send your enquiry.");
          }
          setSent(true);
        } catch (reason) {
          submitted.current = false;
          setError(reason instanceof Error ? reason.message : "Could not send your enquiry.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        type="text"
        name="hp_leave_blank"
        className="reach-honeypot"
        tabIndex={-1}
        autoComplete="off"
        defaultValue=""
        readOnly
        aria-hidden="true"
        data-1p-ignore
        data-lpignore="true"
        onFocus={(event) => event.currentTarget.removeAttribute("readonly")}
      />
      <input type="hidden" name="sourceService" value={defaultSourceService} />
      <label className="reach-field">
        <span>
          Name <abbr title="required">*</abbr>
        </span>
        <input name="name" required autoComplete="name" />
      </label>
      <label className="reach-field">
        <span>
          Phone <abbr title="required">*</abbr>
        </span>
        <input name="phone" type="tel" required autoComplete="tel" />
      </label>
      <label className="reach-field">
        <span>
          Email address <abbr title="required">*</abbr>
        </span>
        <input name="email" type="email" required autoComplete="email" />
      </label>
      <label className="reach-field">
        <span>
          Event type <abbr title="required">*</abbr>
        </span>
        <select name="eventType" required value={eventType} onChange={(e) => setEventType(e.target.value)}>
          <option value="">Select event type</option>
          {PUBLIC_EVENT_TYPES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <label className="reach-field">
        <span>
          Services interested in <abbr title="required">*</abbr>
        </span>
        <select
          name="servicesInterestedIn"
          required
          value={servicesInterestedIn}
          onChange={(e) => setServicesInterestedIn(e.target.value)}
        >
          <option value="">Select services</option>
          {PUBLIC_SERVICES_INTERESTED.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <label className="reach-field">
        <span>
          Event Location <abbr title="required">*</abbr>
        </span>
        <input name="venue" required autoComplete="off" />
      </label>
      <label className="reach-field">
        <span>
          Event Details <abbr title="required">*</abbr>
        </span>
        <textarea name="message" rows={4} required />
      </label>
      {error && <p className="reach-error">{error}</p>}
      <button className="reach-submit" type="submit" disabled={busy}>
        {busy ? "Sending…" : "Send enquiry"}
      </button>
    </form>
  );
}