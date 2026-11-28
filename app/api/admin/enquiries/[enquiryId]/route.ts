import { handlePlatform, readJson } from "../../../../lib/platform";
import { convertEnquiry } from "../../../../lib/studio/convert-enquiry";
import { updateEnquiry } from "../../../../lib/studio/enquiries";
import { requireStaffSession } from "../../../../lib/studio/session";

export async function PATCH(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  const { enquiryId } = await context.params;
  return handlePlatform(async () => {
    await requireStaffSession(request);
    const body = await readJson(request);
    return updateEnquiry(enquiryId, { status: String((body as { status?: unknown }).status ?? "") });
  });
}

export async function POST(request: Request, context: { params: Promise<{ enquiryId: string }> }) {
  const { enquiryId } = await context.params;
  return handlePlatform(async () => {
    const staff = await requireStaffSession(request);
    return convertEnquiry(enquiryId, staff.uid);
  });
}