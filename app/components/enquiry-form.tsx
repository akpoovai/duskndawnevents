"use client";

import { useState } from "react";

const fields: Array<{
  name: string;
  label: string;
  placeholder: string;
  type?: string;
  multiline?: boolean;
}> = [
  { name: "name", label: "Name", placeholder: "Your name" },
  { name: "phone", label: "Phone", placeholder: "Your phone number" },
  { name: "email", label: "Email address", placeholder: "Your email address", type: "email" },
  { name: "location", label: "Event location", placeholder: "Where the celebration is" },
  { name: "details", label: "Event details", placeholder: "Tell us about the day", multiline: true },
];

export function EnquiryForm() {
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <p className="reach-thanks" role="status">
        Thank you. We have your note and will be in touch.
      </p>
    );
  }

  return (
    <form
      className="reach-form"
      onSubmit={(event) => {
        event.preventDefault();
        setSent(true);
      }}
    >
      {fields.map((field) => (
        <label key={field.name} className="reach-field">
          <span>
            {field.label} <abbr title="required">*</abbr>
          </span>
          {field.multiline ? (
            <textarea name={field.name} required placeholder={field.placeholder} rows={4} />
          ) : (
            <input name={field.name} type={field.type ?? "text"} required placeholder={field.placeholder} />
          )}
        </label>
      ))}
      <button className="story-pill" type="submit">
        Send message
      </button>
    </form>
  );
}
