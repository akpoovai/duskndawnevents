import { EnquiryInputError, createEnquiry } from "../../lib/studio/enquiries";
import { enquirySourceKey } from "../../lib/studio/enquiry-guard";

const MAX_BODY = 32_000;

export async function POST(request: Request) {
  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return rejected();
  }
  if (raw.length > MAX_BODY) return rejected();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return rejected();
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return rejected();
  try {
    const result = await createEnquiry(body as Record<string, unknown>, enquirySourceKey(request));
    if (result.status === "limited") return Response.json({ error: "Please try again later." }, { status: 429 });
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof EnquiryInputError) return rejected();
    console.error("Enquiry submission failed", error instanceof Error ? error.name : "Error");
    return Response.json({ error: "Could not submit enquiry." }, { status: 500 });
  }
}

function rejected() {
  return Response.json({ error: "Please check the form and try again." }, { status: 400 });
}
