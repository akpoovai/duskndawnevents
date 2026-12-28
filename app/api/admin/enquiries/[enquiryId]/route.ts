import { handlePlatform, readJson } from "../../../../lib/platform";
import { convertEnquiry } from "../../../../lib/studio/convert-enquiry";
import { getEnquiry, updateEnquiry } from "../../../../lib/studio/enquiries";
import { requireStaffSession } from "../../../../lib/studio/session";

export async function GET(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  const { enquiryId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return getEnquiry(enquiryId);
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  const { enquiryId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const body = await readJson(request);
    const record = body as { status?: string; internalNotes?: string; followUpNotes?: string };
    return updateEnquiry(enquiryId, record);
  });
}

export async function POST(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  const { enquiryId } = await context.params;
  return handlePlatform(request, async () => {
    const staff = await requireStaffSession(request);
    return convertEnquiry(enquiryId, staff.uid);
  });
}