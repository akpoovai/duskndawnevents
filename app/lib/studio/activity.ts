import "server-only";

import { adminDb } from "../firebase-admin";

export type ActivityInput = {
  type: string;
  clientId?: string;
  eventId?: string;
  actorUid: string;
  actorRole: "staff" | "client" | "system";
  metadata?: Record<string, unknown>;
};

export async function logActivity(input: ActivityInput) {
  const now = Date.now();
  const ref = adminDb.collection("activityLogs").doc();
  await ref.set({
    type: input.type,
    clientId: input.clientId ?? null,
    eventId: input.eventId ?? null,
    actorUid: input.actorUid,
    actorRole: input.actorRole,
    metadata: input.metadata ?? {},
    createdAt: now,
  });
  if (input.clientId) {
    await adminDb
      .collection("clients")
      .doc(input.clientId)
      .collection("activity")
      .doc(ref.id)
      .set({ type: input.type, eventId: input.eventId ?? null, actorUid: input.actorUid, actorRole: input.actorRole, metadata: input.metadata ?? {}, createdAt: now });
  }
}

export async function listClientActivity(clientId: string, limit = 100) {
  const snapshot = await adminDb.collection("clients").doc(clientId).collection("activity").orderBy("createdAt", "desc").limit(limit).get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}