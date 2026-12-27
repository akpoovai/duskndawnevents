import { EnquiryInputError, createEnquiry } from "../../lib/studio/enquiries";
import { enquirySourceKey } from "../../lib/studio/enquiry-guard";

const MAX_BODY = 32_000;

export async function POST(request: Request) {
  const wantsHtml = !(request.headers.get("content-type") ?? "").includes("application/json");
  let body: Record<string, unknown>;
  try {
    body = await readEnquiryBody(request);
  } catch {
    return failed(wantsHtml, "Please check the form and try again.", 400);
  }
  try {
    const result = await createEnquiry(body, enquirySourceKey(request));
    if (result.status === "limited") return failed(wantsHtml, "Please try again later.", 429);
    if (!result.id) return failed(wantsHtml, "Could not submit enquiry.", 400);
    if (wantsHtml) {
      return Response.redirect(new URL("/contact?enquiry=received", request.url), 303);
    }
    return Response.json({ ok: true, id: result.id }, { status: 201 });
  } catch (error) {
    if (error instanceof EnquiryInputError) return failed(wantsHtml, "Please check the form and try again.", 400);
    console.error("Enquiry submission failed", error instanceof Error ? error.name : "Error");
    return failed(wantsHtml, "Could not submit enquiry.", 500);
  }
}

async function readEnquiryBody(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const raw = await request.text();
    if (raw.length > MAX_BODY) throw new Error("too large");
    const body = JSON.parse(raw) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
    return body as Record<string, unknown>;
  }
  const form = await request.formData();
  const body: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") body[key] = value;
  }
  return body;
}

function failed(wantsHtml: boolean, error: string, status: number) {
  if (wantsHtml) {
    return new Response(null, {
      status: 303,
      headers: { Location: "/contact?enquiry=error" },
    });
  }
  return Response.json({ error }, { status });
}
