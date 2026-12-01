import { createEnquiry } from "../../lib/studio/enquiries";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const enquiry = await createEnquiry(body as Record<string, unknown>);
    return Response.json({ ok: true, enquiryId: enquiry.id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not submit enquiry.";
    const status = message.includes("already received") ? 429 : 400;
    return Response.json({ error: message }, { status });
  }
}