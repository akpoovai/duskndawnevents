import "server-only";

import { DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getR2BucketName, r2Client } from "./r2";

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
