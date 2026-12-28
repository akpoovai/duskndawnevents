import { handlePlatform, PlatformError, readJson } from "../../../../../../lib/platform";
import {
  acknowledgeSelectionCompletion,
  getGalleryWorkspace,
  patchGallerySettings,
  reopenGallerySelection,
  staffResolveDownload,
} from "../../../../../../lib/studio/gallery-management";

export async function GET(request: Request, context: { params: Promise<{ clientId: string; eventId: string }> }) {
  const { clientId, eventId } = await context.params;
  const folderId = new URL(request.url).searchParams.get("folder") ?? undefined;
  return handlePlatform(request, () => getGalleryWorkspace(request, clientId, eventId, { folderId }));
}

export async function PATCH(request: Request, context: { params: Promise<{ clientId: string; eventId: string }> }) {
  const { clientId, eventId } = await context.params;
  return handlePlatform(request, async () => patchGallerySettings(request, clientId, eventId, await readJson(request)));
}

export async function POST(request: Request, context: { params: Promise<{ clientId: string; eventId: string }> }) {
  const { clientId, eventId } = await context.params;
  return handlePlatform(request, async () => {
    const body = (await readJson(request)) as { action?: unknown; reason?: unknown; decision?: unknown };
    const action = String(body.action ?? "");
    if (action === "acknowledge_completion") return acknowledgeSelectionCompletion(request, clientId, eventId);
    if (action === "reopen") return reopenGallerySelection(request, clientId, eventId, String(body.reason ?? ""));
    if (action === "download") {
      const decision = body.decision === "reject" ? "reject" : "approve";
      return staffResolveDownload(request, clientId, eventId, decision);
    }
    throw new PlatformError(400, "Unknown action.");
  });
}