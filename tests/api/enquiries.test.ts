import { afterEach, describe, expect, it } from "vitest";
import { api, cleanupEnquiry, enquiryCount, totalEnquiries } from "../support/isolated";

const emails: string[] = [];

function address(label: string) {
  const email = `suite-${label}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  emails.push(email);
  return email;
}

function enquiry(email: string, message: string, extra: Record<string, unknown> = {}) {
  return {
    name: "Suite Test",
    phone: "9344131116",
    email,
    eventType: "Wedding",
    servicesInterestedIn: "Photography",
    venue: "Test venue",
    eventDate: "2026-12-20",
    message,
    ...extra,
  };
}

async function post(body: unknown, raw?: string) {
  return api("/api/enquiries", null, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ?? JSON.stringify(body),
  });
}

afterEach(async () => {
  await Promise.all(emails.splice(0).map((email) => cleanupEnquiry(email)));
});

describe("enquiry API", () => {
  it("stores a valid enquiry", async () => {
    const email = address("valid");
    const response = await post(enquiry(email, "Hello from the isolated suite"));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
    expect(await enquiryCount(email)).toBe(1);
  });

  it("rejects a missing required field without storing a record", async () => {
    const email = address("missing");
    const body = enquiry(email, "This should not be stored");
    delete (body as { name?: string }).name;
    const before = await totalEnquiries();
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Please check the form and try again." });
    expect(await enquiryCount(email)).toBe(0);
    expect(await totalEnquiries()).toBe(before);
  });

  it("rejects an invalid email without storing a record", async () => {
    const email = address("invalid-email");
    const before = await totalEnquiries();
    const response = await post(enquiry(email, "Hello <script>alert(1)</script>", { email: "not-an-email" }));
    expect(response.status).toBe(400);
    expect(await enquiryCount(email)).toBe(0);
    expect(await enquiryCount("not-an-email")).toBe(0);
    expect(await totalEnquiries()).toBe(before);
  });

  it("rejects malformed requests without storing a record", async () => {
    const before = await totalEnquiries();
    const malformed = await post(undefined, "{");
    const empty = await post(undefined, "null");
    const list = await post(undefined, "[]");
    expect(malformed.status).toBe(400);
    expect(empty.status).toBe(400);
    expect(list.status).toBe(400);
    expect(await totalEnquiries()).toBe(before);
  });

  it("accepts a honeypot submission without storing an enquiry", async () => {
    const email = address("honeypot");
    const response = await post(enquiry(email, "This is spam", { company: "not-a-person" }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
    expect(await enquiryCount(email)).toBe(0);
  });

  it("accepts a duplicate enquiry without a second record", async () => {
    const email = address("duplicate");
    const body = enquiry(email, "Same message");
    const first = await post(body);
    const second = await post(body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await enquiryCount(email)).toBe(1);
  });

  it("rate limits a fourth different enquiry from the same email", async () => {
    const email = address("limited");
    const statuses: number[] = [];
    for (const message of ["First note", "Second note", "Third note", "Fourth note"]) {
      const response = await post(enquiry(email, message));
      statuses.push(response.status);
    }
    expect(statuses).toEqual([201, 201, 201, 429]);
    expect(await enquiryCount(email)).toBe(3);
  });
});
