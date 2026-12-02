import "server-only";

import { adminDb } from "../firebase-admin";
import { listEvents, ownedEvent, PlatformError, requireStaff } from "../platform";
import { foldersForClientPortal, listSubGalleries } from "./sub-galleries";

export type GalleryStatus = "ongoing_selection" | "album_issued";

async function selectedIds(eventId: string) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("selections").get();
  return new Set(snapshot.docs.map((doc) => doc.id));
}

async function folderStats(eventId: string, selections: Set<string>) {
  const snapshot = await adminDb.collection("events").doc(eventId).collection("assets").where("status", "==", "completed").get();
  const mediaCount: Record<string, number> = {};
  const selectedCount: Record<string, number> = {};
  for (const doc of snapshot.docs) {
    const subGalleryId = String(doc.data().subGalleryId ?? "main");
    mediaCount[subGalleryId] = (mediaCount[subGalleryId] ?? 0) + 1;
    if (selections.has(doc.id)) selectedCount[subGalleryId] = (selectedCount[subGalleryId] ?? 0) + 1;
  }
  return { mediaCount, selectedCount };
}

async function weddingDateForClient(clientId: string) {
  const events = (await listEvents())
    .filter((event) => event.clientId === clientId && event.status !== "cancelled" && !event.archived)
    .sort((a, b) => b.createdAt - a.createdAt);
  const dates: string[] = [];
  for (const event of events) {
    if (event.date) dates.push(event.date);
    const folders = await listSubGalleries(event.id, { ensureDefault: false });
    for (const folder of folders) {
      if (folder.date) dates.push(folder.date);
    }
  }
  dates.sort();
  return dates[0] ?? events[0]?.date ?? "";
}

export async function listManageClients(request: Request) {
  await requireStaff(request);
  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status");
  const clients = await adminDb.collection("clients").get();
  const events = await listEvents();
  const rows = await Promise.all(
    clients.docs.map(async (doc) => {
      const id = doc.id;
      const data = doc.data();
      const galleryStatus: GalleryStatus = data.galleryStatus === "album_issued" ? "album_issued" : "ongoing_selection";
      const clientEvents = events.filter((event) => event.clientId === id && event.status !== "cancelled" && !event.archived);
      const selectionTotal = clientEvents.reduce((sum, event) => sum + event.selectionCount, 0);
      const weddingDate = await weddingDateForClient(id);
      return {
        id,
        name: String(data.name ?? ""),
        email: String(data.email ?? ""),
        eventCount: clientEvents.length,
        selectionTotal,
        galleryStatus,
        weddingDate,
      };
    }),
  );
  return rows
    .filter((row) => {
      if (!statusFilter || statusFilter === "all") return true;
      return row.galleryStatus === statusFilter;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function updateManageClientStatus(request: Request, clientId: string, body: unknown) {
  await requireStaff(request);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(clientId)) throw new PlatformError(404, "Client was not found.");
  if (!body || typeof body !== "object") throw new PlatformError(400, "Status is required.");
  const status = (body as { galleryStatus?: unknown }).galleryStatus;
  if (status !== "ongoing_selection" && status !== "album_issued") {
    throw new PlatformError(400, "Status must be ongoing_selection or album_issued.");
  }
  const ref = adminDb.collection("clients").doc(clientId);
  const snap = await ref.get();
  if (!snap.exists) throw new PlatformError(404, "Client was not found.");
  await ref.update({ galleryStatus: status, updatedAt: Date.now() });
  return { id: clientId, galleryStatus: status };
}

export async function getManageClient(request: Request, clientId: string) {
  await requireStaff(request);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(clientId)) throw new PlatformError(404, "Client was not found.");
  const client = await adminDb.collection("clients").doc(clientId).get();
  if (!client.exists) throw new PlatformError(404, "Client was not found.");
  const data = client.data() ?? {};
  const galleryStatus: GalleryStatus = data.galleryStatus === "album_issued" ? "album_issued" : "ongoing_selection";
  const events = (await listEvents())
    .filter((event) => event.clientId === clientId && event.status !== "cancelled" && !event.archived)
    .sort((a, b) => b.createdAt - a.createdAt);
  const galleries = await Promise.all(
    events.map(async (event) => {
      const [folders, selections] = await Promise.all([
        foldersForClientPortal(await listSubGalleries(event.id, { ensureDefault: false })),
        selectedIds(event.id),
      ]);
      const { selectedCount } = await folderStats(event.id, selections);
      return {
        eventId: event.id,
        name: event.name,
        date: event.date,
        selectionLimit: event.selectionLimit,
        favouriteLimit: event.favouriteLimit,
        selectionCount: event.selectionCount,
        favouriteCount: event.favouriteCount,
        downloadPermissionStatus: event.downloadPermissionStatus,
        downloadRequestAt: event.downloadRequestAt,
        selectionEnabled: event.selectionEnabled,
        selectionsLocked: event.selectionsLocked,
        selectionCompletedAt: event.selectionCompletedAt,
        selectionCompletionAckAt: event.selectionCompletionAckAt,
        unseenSelectionCompletion: event.selectionsLocked && !event.selectionCompletionAckAt,
        folders: folders.map((folder) => ({
          id: folder.id,
          name: folder.name,
          date: folder.date,
          selectedCount: selectedCount[folder.id] ?? 0,
        })),
      };
    }),
  );
  return {
    client: {
      id: clientId,
      name: String(data.name ?? ""),
      email: String(data.email ?? ""),
      phone: String(data.phone ?? ""),
      createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
      galleryStatus,
      weddingDate: await weddingDateForClient(clientId),
    },
    galleries,
  };
}

export async function getManageFolderSelections(request: Request, eventId: string, subGalleryId: string) {
  await ownedEvent(request, eventId);
  const folder = await adminDb.collection("events").doc(eventId).collection("subGalleries").doc(subGalleryId).get();
  if (!folder.exists) throw new PlatformError(404, "Folder was not found.");
  const selections = await selectedIds(eventId);
  const snapshot = await adminDb.collection("events").doc(eventId).collection("assets").where("status", "==", "completed").get();
  const media = snapshot.docs
    .filter((doc) => selections.has(doc.id) && String(doc.data().subGalleryId ?? "main") === subGalleryId)
    .map((doc) => ({
      assetId: doc.id,
      filename: String(doc.data().originalFilename ?? "photo"),
      contentType: String(doc.data().contentType ?? ""),
      subGalleryId,
    }))
    .sort((a, b) => a.filename.localeCompare(b.filename));
  return {
    folder: { id: subGalleryId, name: String(folder.data()?.name ?? ""), date: String(folder.data()?.date ?? "") },
    media,
    selectedCount: media.length,
  };
}