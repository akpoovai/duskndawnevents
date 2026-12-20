import "server-only";

import { adminDb } from "../firebase-admin";
import {
  clientFrom,
  listClientProfiles,
  listEvents,
  PlatformError,
  requireStaff,
  type ClientProfile,
  type StudioEvent,
} from "../platform";
import { CLIENT_RELATIONSHIP_STATUSES } from "./constants";
import { listAlbumProjects, type AlbumProject } from "./album-projects";
import { listEnquiries } from "./enquiries";
import { listClientActivity } from "./activity";

export type ClientRelationshipStatus = (typeof CLIENT_RELATIONSHIP_STATUSES)[number];
export type DirectorySort = "recent" | "name" | "upcoming" | "activity";
export type DirectoryFilter =
  | "all"
  | "lead"
  | "active"
  | "completed"
  | "archived"
  | "upcoming"
  | "pending_album";

export type ClientDirectoryRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  relationshipStatus: ClientRelationshipStatus;
  accountStatus: ClientProfile["status"];
  archived: boolean;
  eventCount: number;
  galleryCount: number;
  albumCount: number;
  pendingAlbumApprovals: number;
  latestEventDate: string;
  nextEventDate: string;
  createdAt: number;
  lastActivityAt: number;
};

export function deriveRelationshipStatus(client: ClientProfile, events: StudioEvent[]): ClientRelationshipStatus {
  const stored = (client as ClientProfile & { relationshipStatus?: string }).relationshipStatus;
  if (CLIENT_RELATIONSHIP_STATUSES.includes(stored as ClientRelationshipStatus)) return stored as ClientRelationshipStatus;
  if (client.archived) return "archived";
  const hasUpcoming = events.some(
    (event) => event.date >= new Date().toISOString().slice(0, 10) && !["closed", "cancelled", "final_delivery"].includes(event.status),
  );
  if (hasUpcoming) return "active";
  if (client.galleryStatus === "album_issued" || events.every((e) => ["closed", "final_delivery", "event_completed"].includes(e.status))) {
    return events.length ? "completed" : "lead";
  }
  return events.length ? "active" : "lead";
}

const PENDING_ALBUM = new Set(["awaiting_client_review", "revision_requested", "awaiting_final_approval", "reopened"]);

export async function getClientDirectory(
  request: Request,
  options: { search?: string; filter?: DirectoryFilter; sort?: DirectorySort },
) {
  await requireStaff(request);
  const clients = await listClientProfiles();
  const events = await listEvents();
  const albums = await listAlbumProjects();
  const today = new Date().toISOString().slice(0, 10);

  const eventsByClient = new Map<string, StudioEvent[]>();
  for (const event of events) {
    const bucket = eventsByClient.get(event.clientId) ?? [];
    bucket.push(event);
    eventsByClient.set(event.clientId, bucket);
  }

  const albumsByClient = new Map<string, AlbumProject[]>();
  for (const album of albums) {
    const bucket = albumsByClient.get(album.clientId) ?? [];
    bucket.push(album);
    albumsByClient.set(album.clientId, bucket);
  }

  const activityLatest = new Map<string, number>();
  const activitySnap = await adminDb.collection("activityLogs").orderBy("createdAt", "desc").limit(500).get();
  for (const doc of activitySnap.docs) {
    const clientId = String(doc.data().clientId ?? "");
    if (!clientId || activityLatest.has(clientId)) continue;
    activityLatest.set(clientId, Number(doc.data().createdAt ?? 0));
  }

  let rows: ClientDirectoryRow[] = clients.map((client) => {
    const clientEvents = eventsByClient.get(client.id) ?? [];
    const clientAlbums = albumsByClient.get(client.id) ?? [];
    const dates = clientEvents.map((event) => event.date).filter(Boolean).sort();
    const latestEventDate = dates.at(-1) ?? "";
    const nextDates = clientEvents
      .map((event) => event.date)
      .filter((date) => date && date >= today)
      .sort();
    const pendingAlbumApprovals = clientAlbums.filter((album) => PENDING_ALBUM.has(album.reviewStatus)).length;
    return {
      id: client.id,
      name: client.name,
      email: client.email,
      phone: client.phone,
      relationshipStatus: deriveRelationshipStatus(client, clientEvents),
      accountStatus: client.status,
      archived: client.archived,
      eventCount: clientEvents.length,
      galleryCount: clientEvents.length,
      albumCount: clientAlbums.length,
      pendingAlbumApprovals,
      latestEventDate,
      nextEventDate: nextDates[0] ?? "",
      createdAt: client.createdAt,
      lastActivityAt: activityLatest.get(client.id) ?? client.updatedAt,
    };
  });

  const needle = (options.search ?? "").trim().toLowerCase();
  if (needle) {
    rows = rows.filter((row) => `${row.name} ${row.email} ${row.phone}`.toLowerCase().includes(needle));
  }

  const filter = options.filter ?? "all";
  if (filter === "lead" || filter === "active" || filter === "completed" || filter === "archived") {
    rows = rows.filter((row) => row.relationshipStatus === filter);
  } else if (filter === "upcoming") {
    rows = rows.filter((row) => Boolean(row.nextEventDate));
  } else if (filter === "pending_album") {
    rows = rows.filter((row) => row.pendingAlbumApprovals > 0);
  }

  const sort = options.sort ?? "recent";
  rows.sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name);
    if (sort === "upcoming") return (a.nextEventDate || "9999").localeCompare(b.nextEventDate || "9999");
    if (sort === "activity") return b.lastActivityAt - a.lastActivityAt;
    return b.createdAt - a.createdAt;
  });

  return rows;
}

export const ACTIVITY_COPY: Record<string, (meta: Record<string, unknown>) => { title: string; href?: string }> = {
  client_created: () => ({ title: "Client created" }),
  client_updated: () => ({ title: "Client information updated" }),
  event_created: (meta) => ({ title: "Event created", href: meta.eventId ? `/admin/events/${meta.eventId}` : undefined }),
  event_updated: (meta) => ({ title: "Event updated", href: meta.eventId ? `/admin/events/${meta.eventId}` : undefined }),
  selection_completed: (meta) => ({
    title: "Gallery selection completed",
    href: meta.clientId ? `/admin/manage-clients/${meta.clientId}` : meta.eventId ? `/admin/events/${meta.eventId}` : undefined,
  }),
  album_created: (meta) => ({ title: "Album created", href: meta.albumId ? `/admin/albums/${meta.albumId}` : undefined }),
  album_sent_for_review: (meta) => ({ title: "Album sent for client review", href: meta.albumId ? `/admin/albums/${meta.albumId}` : undefined }),
  album_page_approved: (meta) => ({ title: `Client approved album page ${meta.pageNumber ?? ""}`, href: meta.albumId ? `/admin/albums/${meta.albumId}` : undefined }),
  album_page_revision: (meta) => ({ title: `Client requested changes on page ${meta.pageNumber ?? ""}`, href: meta.albumId ? `/admin/albums/${meta.albumId}` : undefined }),
  album_finally_approved: (meta) => ({ title: "Final album approval recorded", href: meta.albumId ? `/admin/albums/${meta.albumId}` : undefined }),
  album_reopened: (meta) => ({ title: "Final album approval reopened", href: meta.albumId ? `/admin/albums/${meta.albumId}` : undefined }),
  internal_note_added: () => ({ title: "Internal note added" }),
  enquiry_converted: (meta) => ({ title: "Enquiry converted to client", href: meta.enquiryId ? `/admin/enquiries/${meta.enquiryId}` : undefined }),
};

export async function getClientHub(request: Request, clientId: string) {
  await requireStaff(request);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(clientId)) throw new PlatformError(404, "Client was not found.");
  const snap = await adminDb.collection("clients").doc(clientId).get();
  if (!snap.exists) throw new PlatformError(404, "Client was not found.");
  const client = clientFrom(clientId, snap.data() ?? {});
  const events = (await listEvents()).filter((event) => event.clientId === clientId);
  const profile = {
    ...client,
    relationshipStatus: deriveRelationshipStatus(client, events),
  };

  const albums = (await listAlbumProjects({ clientId })).map((album) => ({
    id: album.id,
    title: album.title,
    eventId: album.eventId,
    eventName: album.eventName,
    pageCount: album.pageCount,
    reviewStatus: album.reviewStatus,
    productionStatus: album.productionStatus,
    approvalProgress: album.approvalProgress,
    finalApprovedAt: album.finalApprovedAt,
    updatedAt: album.updatedAt,
  }));

  const enquiries = (await listEnquiries()).filter(
    (row) => row.convertedClientId === clientId || row.email.toLowerCase() === String(client.email ?? "").toLowerCase(),
  );

  const packages = events.map((event) => {
    const enquiry = enquiries.find((row) => row.convertedClientId === clientId && row.eventDate === event.date);
    return {
      eventId: event.id,
      eventName: event.name,
      eventDate: event.date,
      packageName: event.type,
      services: enquiry?.servicesInterestedIn ?? "",
      bookingDate: event.createdAt,
    };
  });

  const galleries = events.map((event) => ({
    eventId: event.id,
    eventName: event.name,
    title: event.name,
    eventDate: event.date,
    photoCount: event.mediaCount,
    videoCount: 0,
    selectionStatus: event.selectionsLocked ? "completed" : `${event.selectionCount}/${event.selectionLimit}`,
    selectionsLocked: event.selectionsLocked,
    downloadsEnabled: event.downloadsEnabled,
    selectionEnabled: event.selectionEnabled,
    status: event.status,
  }));

  const pendingAlbumApprovals = albums.filter((album) => PENDING_ALBUM.has(album.reviewStatus)).length;
  const upcomingEvents = events.filter((event) => event.date >= new Date().toISOString().slice(0, 10)).length;
  const activityRaw = await listClientActivity(clientId, 80);
  const timeline = activityRaw
    .map((row) => {
      const activity = row as {
        id: string;
        type?: string;
        metadata?: Record<string, unknown>;
        eventId?: string;
        createdAt?: number;
        actorRole?: string;
      };
      const meta = (activity.metadata ?? {}) as Record<string, unknown>;
      const copy = ACTIVITY_COPY[activity.type ?? ""]?.(meta) ?? {
        title: String(activity.type ?? "Activity").replaceAll("_", " "),
        href: activity.eventId ? `/admin/events/${activity.eventId}` : undefined,
      };
      return {
        id: activity.id,
        type: activity.type,
        title: copy.title,
        href: copy.href,
        createdAt: Number(activity.createdAt ?? 0),
        actorRole: activity.actorRole,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  const lastActivityAt = timeline[0]?.createdAt ?? client.updatedAt;

  return {
    client: profile,
    summary: {
      totalEvents: events.length,
      totalGalleries: events.length,
      totalAlbums: albums.length,
      upcomingEvents,
      pendingAlbumApprovals,
      lastActivityAt,
    },
    events: events.map((event) => ({
      id: event.id,
      name: event.name,
      type: event.type,
      date: event.date,
      venue: event.venue,
      location: event.location,
      status: event.status,
      galleryStatus: event.selectionsLocked ? "locked" : "open",
      albumStatus: albums.find((album) => album.eventId === event.id)?.reviewStatus ?? null,
    })),
    galleries,
    albums,
    enquiries: enquiries.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      eventType: row.eventType,
      eventDate: row.eventDate,
      servicesInterestedIn: row.servicesInterestedIn,
      status: row.status,
      message: row.message,
    })),
    packages,
    timeline,
  };
}