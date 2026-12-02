"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { MediaGrid, type MediaRecord } from "../../../../../../../../components/panel/media-grid";
import { usePortalContext } from "../../../../../../../../components/panel/portal";

export default function ManageFolderSelectionsPage() {
  const params = useParams<{ clientId: string; eventId: string; subGalleryId: string }>();
  const { call, session } = usePortalContext();
  const [folderName, setFolderName] = useState("");
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session) return;
    call(`/api/admin/manage-clients/${params.clientId}/events/${params.eventId}/folders/${params.subGalleryId}`)
      .then((data) => {
        const payload = data as { folder: { name: string }; media: MediaRecord[] };
        setFolderName(payload.folder.name);
        setMedia(payload.media ?? []);
      })
      .catch((reason) => setError(reason.message));
  }, [session, call, params]);

  return (
    <div className="studio-legacy">
      <nav className="panel-breadcrumbs" aria-label="Breadcrumb">
        <Link href="/admin">Admin</Link>
        <span>/</span>
        <Link href="/admin/manage-clients">Manage Clients</Link>
        <span>/</span>
        <Link href={`/admin/manage-clients/${params.clientId}`}>Client</Link>
        <span>/</span>
        <span aria-current="page">{folderName || "Folder"}</span>
      </nav>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Album selection</p>
          <h1>{folderName || "Folder"}</h1>
        </div>
      </header>
      {error && <p className="panel-error">{error}</p>}
      {media.length === 0 && <p className="panel-status">No photos selected for the album in this folder.</p>}
      <MediaGrid items={media} call={call} compactIcons downloads />
    </div>
  );
}