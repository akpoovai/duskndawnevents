import "server-only";

import { adminDb } from "../firebase-admin";
import { recordFirestoreRead } from "../request-firestore-scope";
import { requireStaff } from "../platform";

/** Lightweight studio badge data (avoids full clients/events scans). */
export async function studioSelectionAlerts(request: Request) {
  await requireStaff(request);
  const snapshot = await adminDb.collection("events").where("selectionsLocked", "==", true).get();
  recordFirestoreRead("events.selectionsLocked", snapshot.size);
  let unseenCompletions = 0;
  for (const doc of snapshot.docs) {
    if (!doc.data().selectionCompletionAckAt) unseenCompletions += 1;
  }
  return { unseenCompletions };
}