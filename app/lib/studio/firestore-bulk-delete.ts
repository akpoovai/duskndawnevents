import "server-only";

import type { CollectionReference, DocumentReference } from "firebase-admin/firestore";
import { adminDb } from "../firebase-admin";

const BULK_WRITER_MAX_RETRIES = 8;

export async function bulkDeleteDocumentRefs(refs: readonly DocumentReference[]) {
  if (!refs.length) return;
  const writer = adminDb.bulkWriter();
  writer.onWriteError((error) => {
    if (error.failedAttempts < BULK_WRITER_MAX_RETRIES) return true;
    return false;
  });
  for (const ref of refs) {
    writer.delete(ref);
  }
  await writer.close();
}

export async function deleteCollectionByListing(collection: CollectionReference) {
  const refs = await collection.listDocuments();
  await bulkDeleteDocumentRefs(refs);
}