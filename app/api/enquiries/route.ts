import { createEnquiry } from "../../lib/studio/enquiries";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const enquiry = await createEnquiry(body as Record<string, unknown>);
    return Response.json({ ok: true, enquiryId: enquiry.id }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not submit enquiry." }, { status: 400 });
  }
}