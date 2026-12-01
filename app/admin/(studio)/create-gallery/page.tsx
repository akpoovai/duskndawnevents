"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GalleryBreadcrumbs } from "../../../components/panel/gallery-breadcrumbs";
import { MediaGrid, type MediaRecord } from "../../../components/panel/media-grid";
import { usePortalContext } from "../../../components/panel/portal";
import { DeleteClientDialog } from "../../../components/panel/delete-client-dialog";
import { Uploader } from "../../../components/panel/uploader";

type SubGallery = { id: string; name: string; date: string };

type ClientOption = { id: string; name: string; email: string };

export default function CreateClientGalleryPage() {
  const { call, session } = usePortalContext();
  const search = useSearchParams();
  const router = useRouter();
  const queryClientId = search.get("clientId") ?? "";
  const queryEventId = search.get("eventId") ?? "";

  const [clientId, setClientId] = useState(queryClientId);
  const [eventId, setEventId] = useState(queryEventId);
  const [clientName, setClientName] = useState("");
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);
  const [existingClients, setExistingClients] = useState<ClientOption[]>([]);
  const [selectedExisting, setSelectedExisting] = useState("");

  const [subGalleries, setSubGalleries] = useState<SubGallery[]>([]);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderDate, setFolderDate] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loadGallery = useCallback(
    async (id: string) => {
      const detail = await call(`/api/admin/events/${id}`);
      setClientName(String((detail.event as { clientName?: string }).clientName ?? clientName));
      setSubGalleries((detail.subGalleries as SubGallery[]) ?? []);
      setMedia((detail.media as MediaRecord[]) ?? []);
    },
    [call, clientName],
  );

  useEffect(() => {
    if (!session) return;
    call("/api/admin/clients")
      .then((rows) => setExistingClients(rows as unknown as ClientOption[]))
      .catch(() => undefined);
  }, [session, call]);

  useEffect(() => {
    if (!session || !eventId) return;
    loadGallery(eventId).catch((reason) => setError(reason.message));
  }, [session, eventId, loadGallery]);

  useEffect(() => {
    if (queryClientId) setClientId(queryClientId);
    if (queryEventId) setEventId(queryEventId);
  }, [queryClientId, queryEventId]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of media) {
      const id = item.subGalleryId ?? "main";
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }, [media]);

  const openFolder = subGalleries.find((folder) => folder.id === openFolderId);
  const folderMedia = useMemo(
    () => (openFolderId ? media.filter((item) => (item.subGalleryId ?? "main") === openFolderId) : []),
    [media, openFolderId],
  );

  async function createNewClient(form: FormData) {
    setBusy(true);
    setError("");
    try {
      const payload = {
        name: String(form.get("name") ?? ""),
        email: String(form.get("email") ?? ""),
        phone: String(form.get("phone") ?? ""),
        address: String(form.get("address") ?? ""),
        brideName: String(form.get("brideName") ?? ""),
        groomName: String(form.get("groomName") ?? ""),
        bridePhone: String(form.get("bridePhone") ?? ""),
        groomPhone: String(form.get("groomPhone") ?? ""),
      };
      const result = await call("/api/admin/gallery-workflow", { method: "POST", body: JSON.stringify(payload) });
      const client = result.client as { id: string; name: string; email: string };
      const event = result.event as { id: string };
      const temporaryPassword = String(result.temporaryPassword ?? "");
      setClientId(client.id);
      setEventId(event.id);
      setClientName(client.name);
      setCredentials({ email: client.email, password: temporaryPassword });
      router.replace(`/admin/create-gallery?clientId=${client.id}&eventId=${event.id}`);
      setMessage("Client and gallery created.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the client.");
    } finally {
      setBusy(false);
    }
  }

  async function attachExistingClient() {
    if (!selectedExisting) return;
    setBusy(true);
    setError("");
    try {
      const result = await call("/api/admin/gallery-workflow", {
        method: "POST",
        body: JSON.stringify({ clientId: selectedExisting }),
      });
      const client = result.client as { id: string; name: string };
      const event = result.event as { id: string };
      setClientId(client.id);
      setEventId(event.id);
      setClientName(client.name);
      setCredentials(null);
      router.replace(`/admin/create-gallery?clientId=${client.id}&eventId=${event.id}`);
      setMessage(result.created ? "Gallery created for this client." : "Opened this client's gallery.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open the client gallery.");
    } finally {
      setBusy(false);
    }
  }

  async function addFolder() {
    if (!eventId || !folderName.trim() || !folderDate.trim()) {
      setError("Folder name and date are required.");
      return;
    }
    await call(`/api/admin/events/${eventId}/sub-galleries`, {
      method: "POST",
      body: JSON.stringify({ name: folderName.trim(), date: folderDate }),
    });
    setFolderName("");
    setFolderDate("");
    setMessage("Folder added.");
    await loadGallery(eventId);
  }

  async function copyCredentials() {
    if (!credentials) return;
    const text = `Login: ${credentials.email}\nPassword: ${credentials.password}`;
    await navigator.clipboard.writeText(text);
    setMessage("Credentials copied to clipboard.");
  }

  if (openFolderId && openFolder) {
    return (
      <>
        <GalleryBreadcrumbs clientName={clientName} clientId={clientId} eventId={eventId} folderName={openFolder.name} />
        <header className="panel-head">
          <div>
            <p className="panel-kicker">{openFolder.date || "No date"}</p>
            <h1>{openFolder.name}</h1>
          </div>
          <button type="button" className="panel-button-quiet" onClick={() => setOpenFolderId(null)}>
            ← All folders
          </button>
        </header>
        {message && <p className="panel-success">{message}</p>}
        {error && <p className="panel-error">{error}</p>}
        <section className="panel-section">
          <p className="panel-kicker">Upload photos &amp; videos</p>
          <p className="panel-status">{folderCounts[openFolderId] ?? 0} files in this folder.</p>
          <Uploader eventId={eventId} call={call} subGalleryId={openFolderId} onUploaded={() => loadGallery(eventId).catch(() => undefined)} />
        </section>
        <h2>Gallery</h2>
        {folderMedia.length === 0 && <p className="panel-status">No media in this folder yet.</p>}
        <MediaGrid
          items={folderMedia}
          call={call}
          compactIcons
          downloads
          subGalleries={subGalleries}
          onMove={async (assetId, subGalleryId) => {
            await call(`/api/admin/events/${eventId}/media/${assetId}`, { method: "PATCH", body: JSON.stringify({ subGalleryId }) });
            await loadGallery(eventId);
          }}
          onDelete={async (assetId) => {
            await call(`/api/admin/events/${eventId}/media/${assetId}`, { method: "DELETE" });
            await loadGallery(eventId);
          }}
        />
      </>
    );
  }

  return (
    <>
      <GalleryBreadcrumbs clientName={eventId ? clientName : ""} clientId={clientId} eventId={eventId} />
      <header className="panel-head">
        <div>
          <p className="panel-kicker">Studio workflow</p>
          <h1>Create client gallery</h1>
        </div>
      </header>

      {!eventId && (
        <>
          <section className="panel-section">
            <h2>New client</h2>
            <form
              className="panel-form"
              onSubmit={(e) => {
                e.preventDefault();
                createNewClient(new FormData(e.currentTarget));
              }}
            >
              <label>Client name<input name="name" required /></label>
              <label>Email<input name="email" type="email" required /></label>
              <label>Phone number<input name="phone" /></label>
              <label className="panel-span">Address<input name="address" /></label>
              <label>Bride name<input name="brideName" /></label>
              <label>Groom name<input name="groomName" /></label>
              <label>Bride phone<input name="bridePhone" /></label>
              <label>Groom phone<input name="groomPhone" /></label>
              <button className="panel-button panel-span" type="submit" disabled={busy}>
                Create client &amp; gallery
              </button>
            </form>
          </section>
          <section className="panel-section">
            <h2>Existing client</h2>
            <div className="panel-form">
              <label className="panel-span">
                Client
                <select value={selectedExisting} onChange={(e) => setSelectedExisting(e.target.value)}>
                  <option value="">Select a client…</option>
                  {existingClients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name} · {client.email}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="panel-button" disabled={!selectedExisting || busy} onClick={() => attachExistingClient()}>
                Open gallery
              </button>
            </div>
          </section>
        </>
      )}

      {credentials && (
        <section className="panel-section credentials-card">
          <p className="panel-kicker">Client login (staff only)</p>
          <p>
            <strong>Email:</strong> {credentials.email}
          </p>
          <p>
            <strong>Password:</strong> {credentials.password}
          </p>
          <button type="button" className="panel-button-quiet" onClick={() => copyCredentials()}>
            Copy credentials
          </button>
        </section>
      )}

      {eventId && (
        <section className="panel-section">
          <div className="panel-head" style={{ marginBottom: 12 }}>
            <div>
              <p className="panel-kicker">{clientName}</p>
              <h2>Event folders</h2>
            </div>
            {clientId && (
              <button type="button" className="panel-button-quiet panel-button--danger" onClick={() => setDeleteOpen(true)}>
                Delete client
              </button>
            )}
          </div>
          <div className="panel-form">
            <label>
              Folder name
              <input value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="Haldi, Wedding…" />
            </label>
            <label>
              Date
              <input type="date" value={folderDate} onChange={(e) => setFolderDate(e.target.value)} />
            </label>
            <button type="button" className="panel-button" onClick={() => addFolder().catch((reason) => setError(reason.message))}>
              Add folder
            </button>
          </div>
          <div className="folder-card-grid">
            {subGalleries.map((folder) => (
              <article className="folder-card" key={folder.id}>
                <h3>{folder.name}</h3>
                <p className="panel-kicker">{folder.date || "—"}</p>
                <p>{folderCounts[folder.id] ?? 0} items</p>
                <div className="folder-icon-bar" role="toolbar" aria-label={`${folder.name} actions`}>
                  <button type="button" className="photo-icon" title="Open folder" aria-label="Open folder" onClick={() => setOpenFolderId(folder.id)}>
                    →
                  </button>
                  <button type="button" className="photo-icon" title="Upload" aria-label="Upload" onClick={() => setOpenFolderId(folder.id)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    className="photo-icon"
                    title="Rename"
                    aria-label="Rename folder"
                    onClick={() => {
                      const next = window.prompt("Rename folder", folder.name);
                      if (!next?.trim()) return;
                      call(`/api/admin/events/${eventId}/sub-galleries/${folder.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ name: next.trim() }),
                      })
                        .then(() => loadGallery(eventId))
                        .catch((reason) => setError(reason.message));
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="photo-icon photo-icon--delete"
                    title="Delete folder"
                    aria-label="Delete folder"
                    onClick={() => {
                      if (!window.confirm(`Delete folder "${folder.name}"? It must be empty.`)) return;
                      call(`/api/admin/events/${eventId}/sub-galleries/${folder.id}`, { method: "DELETE" })
                        .then(() => loadGallery(eventId))
                        .catch((reason) => setError(reason.message));
                    }}
                  >
                    ×
                  </button>
                </div>
              </article>
            ))}
          </div>
          {subGalleries.length === 0 && <p className="panel-status">Add folders for this client, then upload photos and videos.</p>}
        </section>
      )}

      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      {deleteOpen && clientId && (
        <DeleteClientDialog
          clientName={clientName}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={async (payload) => {
            const result = await call(`/api/admin/clients/${clientId}/permanent`, {
              method: "DELETE",
              body: JSON.stringify(payload),
            });
            if (result.partial || result.success === false) {
              throw new Error(String(result.message ?? "Deletion finished with errors. Review deletion logs and retry if needed."));
            }
            setDeleteOpen(false);
            router.replace("/admin/create-gallery");
          }}
        />
      )}
    </>
  );
}