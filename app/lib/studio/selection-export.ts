import "server-only";

import { GetObjectCommand } from "@aws-sdk/client-s3";
import archiver from "archiver";
import { PassThrough, Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { adminDb } from "../firebase-admin";
import { PlatformError, requireStaff } from "../platform";
import { getR2BucketName, r2Client } from "../r2";
import { logActivity } from "./activity";
import { requireClientEvent } from "./gallery-management";

type ExportFile = {
  assetId: string;
  key: string;
  zipName: string;
};

function sanitizeFilename(value: string) {
  const cleaned = value.replace(/[^\w.\- ()]/g, "").trim();
  return cleaned || "photo";
}

function archiveFilename(clientName: string, eventName: string) {
  const base = `${sanitizeFilename(clientName)}-${sanitizeFilename(eventName)}-selected-photos`.replace(/\.+$/g, "");
  return `${base}.zip`;
}

function assignZipNames(files: { name: string; assetId: string; key: string }[]): ExportFile[] {
  const used = new Map<string, number>();
  return files.map((file) => {
    const safe = sanitizeFilename(file.name);
    const count = used.get(safe.toLowerCase()) ?? 0;
    used.set(safe.toLowerCase(), count + 1);
    let zipName = safe;
    if (count > 0) {
      const dot = safe.lastIndexOf(".");
      zipName = dot > 0 ? `${safe.slice(0, dot)} (${count + 1})${safe.slice(dot)}` : `${safe} (${count + 1})`;
    }
    return { assetId: file.assetId, key: file.key, zipName };
  });
}

function bodyToReadable(body: unknown): Readable {
  if (body instanceof Readable) return body;
  if (body && typeof body === "object" && "transformToWebStream" in body) {
    const web = (body as { transformToWebStream: () => WebReadableStream }).transformToWebStream();
    return Readable.fromWeb(web);
  }
  throw new PlatformError(503, "A selected photo could not be read from storage.");
}

async function listSelectedExportFiles(eventId: string, clientId: string) {
  const selections = await adminDb.collection("events").doc(eventId).collection("selections").get();
  if (selections.empty) throw new PlatformError(400, "No selected photos to export.");

  const files: { assetId: string; key: string; name: string; selectedAt: number }[] = [];
  for (const selection of selections.docs) {
    const assetId = selection.id;
    const asset = await adminDb.collection("events").doc(eventId).collection("assets").doc(assetId).get();
    if (!asset.exists || asset.data()?.status !== "completed") continue;
    const contentType = String(asset.data()?.contentType ?? "");
    if (!contentType.startsWith("image/")) continue;
    const key = asset.data()?.key;
    if (typeof key !== "string" || !key) continue;
    const selectedClientId = selection.data()?.clientId;
    if (typeof selectedClientId === "string" && selectedClientId !== clientId) continue;
    files.push({
      assetId,
      key,
      name: String(asset.data()?.originalFilename ?? `${assetId}.jpg`),
      selectedAt: Number(selection.data()?.selectedAt ?? 0),
    });
  }

  if (files.length === 0) throw new PlatformError(400, "No selected photos are available to export.");
  files.sort((a, b) => a.selectedAt - b.selectedAt || a.name.localeCompare(b.name));
  return assignZipNames(files);
}

export async function exportSelectedPhotosZip(request: Request, clientId: string, eventId: string) {
  const staff = await requireStaff(request);
  const event = await requireClientEvent(clientId, eventId);
  const clientSnap = await adminDb.collection("clients").doc(clientId).get();
  const clientName = String(clientSnap.data()?.name ?? "").trim() || event.clientName || "client";
  const files = await listSelectedExportFiles(eventId, clientId);
  const filename = archiveFilename(clientName, event.name);

  const pass = new PassThrough();
  const archive = archiver("zip", { zlib: { level: 0 } });
  archive.on("error", (error: Error) => {
    pass.destroy(error);
  });
  archive.pipe(pass);

  void (async () => {
    try {
      const bucket = getR2BucketName();
      for (const file of files) {
        const object = await r2Client.send(new GetObjectCommand({ Bucket: bucket, Key: file.key }));
        if (!object.Body) throw new PlatformError(503, "A selected photo could not be read from storage.");
        archive.append(bodyToReadable(object.Body), { name: file.zipName });
      }
      await archive.finalize();
      await logActivity({
        type: "export_selected_photos",
        clientId,
        eventId,
        actorUid: staff.uid,
        actorRole: "staff",
        metadata: { fileCount: files.length },
      });
    } catch (error) {
      try {
        archive.abort();
      } catch {
        /* ignore */
      }
      pass.destroy(error instanceof Error ? error : new Error("Export failed."));
    }
  })();

  return new Response(Readable.toWeb(pass) as unknown as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}