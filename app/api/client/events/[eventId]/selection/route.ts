import { completeSelection, handlePlatform, readJson, toggleSelection } from "../../../../../lib/platform";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await context.params;
  return handlePlatform(request, async () => {
    const body = await readJson(request);
    const action = body && typeof body === "object" ? (body as { action?: unknown }).action : "";
    return action === "complete" ? completeSelection(request, eventId, body) : toggleSelection(request, eventId, body);
  });
}
