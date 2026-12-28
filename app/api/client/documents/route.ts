import { currentSession, handlePlatform } from "../../../lib/platform";
import { documentDownloadUrl, listClientDocuments } from "../../../lib/studio/documents";
import { ForbiddenError } from "../../../lib/auth-server";
import { platformErrorResponse } from "../../../lib/platform";

export async function GET(request: Request) {
  try {
    const session = await currentSession(request);
    if (session.role !== "client") throw new ForbiddenError("Client access is required.");
    const documentId = new URL(request.url).searchParams.get("download");
    if (documentId) {
      const docs = await listClientDocuments(session.uid, false);
      const match = docs.find((doc) => doc.id === documentId);
      if (!match) return Response.json({ error: "Document not found." }, { status: 404 });
      const url = await documentDownloadUrl(match.key, match.name);
      return Response.json({ url });
    }
    return handlePlatform(request, () => listClientDocuments(session.uid, false));
  } catch (error) {
    return platformErrorResponse(error);
  }
}