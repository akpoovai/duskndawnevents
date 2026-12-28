import { firestoreDiagnosticsSnapshot, resetFirestoreDiagnostics } from "../../../lib/firestore-read-diagnostics";
import { handlePlatform, requireStaff } from "../../../lib/platform";

export async function GET(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaff(request);
    const snapshot = firestoreDiagnosticsSnapshot();
    if (!snapshot.enabled) {
      return { enabled: false, message: "Firestore read diagnostics are disabled in production." };
    }
    return snapshot;
  });
}

export async function DELETE(request: Request) {
  return handlePlatform(request, async () => {
    await requireStaff(request);
    resetFirestoreDiagnostics();
    return { cleared: true };
  });
}