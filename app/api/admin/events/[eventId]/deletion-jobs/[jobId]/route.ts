import { advanceEventDeletionJob, handlePlatform } from "../../../../../../lib/platform";

export async function POST(request: Request, context: { params: Promise<{ eventId: string; jobId: string }> }) {
  const { eventId, jobId } = await context.params;
  return handlePlatform(request, () => advanceEventDeletionJob(request, eventId, jobId));
}