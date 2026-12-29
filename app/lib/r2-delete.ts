import "server-only";

import { DeleteObjectCommand, DeleteObjectsCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getR2BucketName, r2Client } from "./r2";

/** S3-compatible DeleteObjects limit per request (R2 matches). */
export const R2_DELETE_OBJECTS_MAX = 1000;

const MISSING_OBJECT_NAMES = new Set(["NotFound", "NoSuchKey", "NotFoundError"]);

export function isMissingStorageObject(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const record = error as { name?: unknown; Code?: unknown; code?: unknown; $metadata?: { httpStatusCode?: unknown } };
  const name = [record.name, record.Code, record.code].find((value) => typeof value === "string") ?? "";
  if (MISSING_OBJECT_NAMES.has(String(name))) return true;
  return record.$metadata?.httpStatusCode === 404;
}

export async function deleteStoredObject(key: string): Promise<"deleted" | "missing"> {
  const bucket = getR2BucketName();
  try {
    await r2Client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    if (isMissingStorageObject(error)) return "missing";
    throw error;
  }
  try {
    await r2Client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    if (isMissingStorageObject(error)) return "missing";
    throw error;
  }
  return "deleted";
}

function deleteObjectErrorMissing(code: unknown) {
  return MISSING_OBJECT_NAMES.has(String(code ?? ""));
}

export type BatchDeleteStoredObjectsResult = {
  deleted: number;
  missing: number;
  failed: { key: string; message: string }[];
};

/**
 * Deletes many objects with DeleteObjects (no per-object Head). Missing keys count as removed.
 */
export async function deleteStoredObjects(keys: readonly string[]): Promise<BatchDeleteStoredObjectsResult> {
  const bucket = getR2BucketName();
  const unique = [...new Set(keys.map((key) => key.trim()).filter(Boolean))];
  if (!unique.length) return { deleted: 0, missing: 0, failed: [] };

  let deleted = 0;
  let missing = 0;
  const failed: { key: string; message: string }[] = [];

  for (let index = 0; index < unique.length; index += R2_DELETE_OBJECTS_MAX) {
    const chunk = unique.slice(index, index + R2_DELETE_OBJECTS_MAX);
    let response;
    try {
      response = await r2Client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: {
            Objects: chunk.map((Key) => ({ Key })),
            Quiet: true,
          },
        }),
      );
    } catch (error) {
      if (isMissingStorageObject(error)) {
        missing += chunk.length;
        continue;
      }
      throw error;
    }

    const errors = response.Errors ?? [];
    const fatal = new Map<string, string>();
    for (const entry of errors) {
      if (!entry.Key) continue;
      if (deleteObjectErrorMissing(entry.Code)) {
        missing += 1;
        continue;
      }
      fatal.set(entry.Key, entry.Message ?? "Delete failed.");
    }
    for (const [key, message] of fatal) {
      failed.push({ key, message });
    }
    deleted += chunk.length - errors.length;
  }

  return { deleted, missing, failed };
}
