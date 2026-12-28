import { handlePlatform, readJson } from "../../../../../lib/platform";
import {
  completeDocument,
  deleteDocument,
  listClientDocuments,
  presignDocumentUpload,
} from "../../../../../lib/studio/documents";
import { requireStaffSession } from "../../../../../lib/studio/session";

export async function GET(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    return listClientDocuments(clientId, true);
  });
}

export async function POST(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    const body = await readJson(request);
    const action = String((body as { action?: unknown }).action ?? "presign");
    if (action === "complete") {
      return completeDocument(clientId, body as Parameters<typeof completeDocument>[1]);
    }
    return presignDocumentUpload(clientId, {
      name: String((body as { name?: unknown }).name ?? "Document"),
      type: String((body as { type?: unknown }).type ?? "other"),
      eventId: String((body as { eventId?: unknown }).eventId ?? ""),
      contentType: String((body as { contentType?: unknown }).contentType ?? "application/pdf"),
      size: Number((body as { size?: unknown }).size ?? 0),
    });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  const documentId = new URL(request.url).searchParams.get("documentId");
  if (!documentId) return Response.json({ error: "documentId required." }, { status: 400 });
  return handlePlatform(request, async () => {
    await requireStaffSession(request);
    await deleteDocument(clientId, documentId);
    return { deleted: true };
  });
}