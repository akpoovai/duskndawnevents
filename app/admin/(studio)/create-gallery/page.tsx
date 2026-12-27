"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GalleryBreadcrumbs } from "../../../components/panel/gallery-breadcrumbs";
import { MediaGrid, type MediaRecord } from "../../../components/panel/media-grid";
import { usePortalContext } from "../../../components/panel/portal";
import { GalleryExpiryStatusPill } from "../../../components/panel/gallery-expiry-status";
import { createPhotosUploadNotifier } from "../../../lib/studio/debounced-photos-notify";
import { claimSingleSubmit, releaseSubmit, shouldStartGalleryLoad } from "../../../lib/studio/view-state";
import { DeleteClientDialog } from "../../../components/panel/delete-client-dialog";
import { Uploader } from "../../../components/panel/uploader";
import "./gallery-create.css";

type SubGallery = { id: string; name: string; date: string };

type ClientOption = { id: string; name: string; email: string };

type ClientLoginDetails = {
  clientId: string;
  email: string;
  temporaryPassword: string;
  notificationsQueued: boolean;
};

const CLIENT_CREDENTIALS_KEY = "duskndawn:new-client-credentials";

function clientPortalLoginUrl() {
  if (typeof window === "undefined") return "/client/login";
  return `${window.location.origin}/client/login`;
}

function storeClientCredentials(details: ClientLoginDetails) {
  sessionStorage.setItem(CLIENT_CREDENTIALS_KEY, JSON.stringify({ ...details, savedAt: Date.now() }));
}

function readClientCredentials(clientId: string): ClientLoginDetails | null {
  try {
    const raw = sessionStorage.getItem(CLIENT_CREDENTIALS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientLoginDetails & { savedAt?: number };
    if (parsed.clientId !== clientId) return null;
    if (Date.now() - Number(parsed.savedAt ?? 0) > 2 * 60 * 60 * 1000) return null;
    return {
      clientId: parsed.clientId,
      email: parsed.email,
      temporaryPassword: parsed.temporaryPassword,
      notificationsQueued: parsed.notificationsQueued === true,
    };
  } catch {
    return null;
  }
}

export default function CreateClientGalleryPage() {
  const { call, session } = usePortalContext();
  const search = useSearchParams();
  const router = useRouter();
  const queryClientId = search.get("clientId") ?? "";
  const queryEventId = search.get("eventId") ?? "";

  const [clientId, setClientId] = useState(queryClientId);
  const [eventId, setEventId] = useState(queryEventId);
  const [clientName, setClientName] = useState("");
  const [loginDetails, setLoginDetails] = useState<ClientLoginDetails | null>(null);
  const [copyNote, setCopyNote] = useState("");
  const [existingClients, setExistingClients] = useState<ClientOption[]>([]);
  const [selectedExisting, setSelectedExisting] = useState("");
  const [clientQuery, setClientQuery] = useState("");
  const [clientsReady, setClientsReady] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [galleryExpiryDate, setGalleryExpiryDate] = useState("");
  const [expiryBusy, setExpiryBusy] = useState(false);

  const [subGalleries, setSubGalleries] = useState<SubGallery[]>([]);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderDate, setFolderDate] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const loadedEventId = useRef("");
  const submitState = useRef({ pending: false });
  const photosNotifyRef = useRef<(() => void) | null>(null);

  const loadGallery = useCallback(
    async (id: string) => {
      const detail = await call(`/api/admin/events/${id}`);
      const eventRow = detail.event as { clientName?: string; galleryExpiryDate?: string };
      setClientName((current) => {
        const incoming = eventRow.clientName;
        return incoming == null ? current : String(incoming);
      });
      setGalleryExpiryDate(String(eventRow.galleryExpiryDate ?? ""));
      setSubGalleries((detail.subGalleries as SubGallery[]) ?? []);
      setMedia((detail.media as MediaRecord[]) ?? []);
    },
    [call],
  );

  useEffect(() => {
    if (!session) return;
    call("/api/admin/clients")
      .then((rows) => setExistingClients(rows as unknown as ClientOption[]))
      .catch(() => undefined)
      .finally(() => setClientsReady(true));
  }, [session, call]);

  useEffect(() => {
    if (eventId) photosNotifyRef.current = createPhotosUploadNotifier(call, eventId);
  }, [call, eventId]);

  useEffect(() => {
    if (!session || !shouldStartGalleryLoad(loadedEventId.current, eventId)) return;
    loadedEventId.current = eventId;
    loadGallery(eventId).catch((reason) => setError(reason.message));
  }, [session, eventId, loadGallery]);

  useEffect(() => {
    if (queryClientId) setClientId(queryClientId);
    if (queryEventId) setEventId(queryEventId);
  }, [queryClientId, queryEventId]);

  useEffect(() => {
    if (!queryClientId) {
      setLoginDetails(null);
      return;
    }
    const stored = readClientCredentials(queryClientId);
    if (stored) setLoginDetails(stored);
  }, [queryClientId]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of media) {
      const id = item.subGalleryId ?? "main";
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }, [media]);

  const visibleFolders = subGalleries.filter((folder) => folder.id !== "main" && folder.name.trim().toLowerCase() !== "main");
  const openFolder = visibleFolders.find((folder) => folder.id === openFolderId) ?? subGalleries.find((folder) => folder.id === openFolderId);
  const folderMedia = useMemo(
    () => (openFolderId ? media.filter((item) => (item.subGalleryId ?? "main") === openFolderId) : []),
    [media, openFolderId],
  );

  const filteredClients = useMemo(() => {
    const query = clientQuery.trim().toLowerCase();
    if (!query) return existingClients;
    return existingClients.filter((client) => `${client.name} ${client.email}`.toLowerCase().includes(query));
  }, [clientQuery, existingClients]);

  const clientOptions = useMemo(() => {
    const selected = existingClients.find((client) => client.id === selectedExisting);
    if (selected && !filteredClients.some((client) => client.id === selected.id)) return [selected, ...filteredClients];
    return filteredClients;
  }, [existingClients, filteredClients, selectedExisting]);

  const canOpenGallery = Boolean(selectedExisting) && existingClients.some((client) => client.id === selectedExisting);

  async function createNewClient(form: FormData) {
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const nextErrors: Record<string, string> = {};
    if (!name) nextErrors.name = "Client name is required.";
    if (!email) nextErrors.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) nextErrors.email = "Enter a valid email address.";
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    if (!claimSingleSubmit(submitState.current)) return;

    setBusy(true);
    setError("");
    try {
      const payload = {
        name,
        email,
        phone: String(form.get("phone") ?? ""),
        address: String(form.get("address") ?? ""),
        brideName: String(form.get("brideName") ?? ""),
        groomName: String(form.get("groomName") ?? ""),
        bridePhone: String(form.get("bridePhone") ?? ""),
        groomPhone: String(form.get("groomPhone") ?? ""),
        galleryExpiryDate: String(form.get("galleryExpiryDate") ?? "").trim(),
      };
      const result = (await call("/api/admin/gallery-workflow", { method: "POST", body: JSON.stringify(payload) })) as {
        client?: { id: string; name: string; email: string };
        event?: { id: string };
        temporaryPassword?: string;
        invitationSent?: boolean;
      };
      const client = result.client as { id: string; name: string; email: string };
      const event = result.event as { id: string };
      const temporaryPassword = String(result.temporaryPassword ?? "");
      const details: ClientLoginDetails = {
        clientId: client.id,
        email: client.email,
        temporaryPassword,
        notificationsQueued: result.invitationSent === true,
      };
      if (temporaryPassword) {
        storeClientCredentials(details);
        setLoginDetails(details);
      }
      setClientId(client.id);
      setEventId(event.id);
      setClientName(client.name);
      router.replace(`/admin/create-gallery?clientId=${client.id}&eventId=${event.id}`);
      setMessage("Client and gallery created. Share the login details below with your client.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the client.");
    } finally {
      releaseSubmit(submitState.current);
      setBusy(false);
    }
  }

  async function attachExistingClient() {
    if (!selectedExisting || !claimSingleSubmit(submitState.current)) return;
    setBusy(true);
    setError("");
    try {
      const result = await call("/api/admin/gallery-workflow", {
        method: "POST",
        body: JSON.stringify({ clientId: selectedExisting }),
      });
      const client = result.client as { id: string; name: string; email?: string };
      const event = result.event as { id: string };
      setClientId(client.id);
      setEventId(event.id);
      setClientName(client.name);
      setLoginDetails(null);
      router.replace(`/admin/create-gallery?clientId=${client.id}&eventId=${event.id}`);
      setMessage(result.created ? "Gallery created. Client notifications were queued." : "Opened this client's gallery.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open the client gallery.");
    } finally {
      releaseSubmit(submitState.current);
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


  if (openFolderId && openFolder) {
    return (
      <div className="gallery-create">
        <GalleryBreadcrumbs clientName={clientName} clientId={clientId} eventId={eventId} folderName={openFolder.name} />
        <header className="gallery-create-hero">
          <p className="gallery-create-kicker">{openFolder.date || "No date"}</p>
          <h1>{openFolder.name}</h1>
        </header>
        <button type="button" className="panel-button-quiet" onClick={() => setOpenFolderId(null)}>
          ← All folders
        </button>
        {message && <p className="workflow-note workflow-note--success">{message}</p>}
        {error && <p className="workflow-note workflow-note--error" role="alert">{error}</p>}
        <section className="workflow-card">
          <p className="panel-kicker">Upload photos &amp; videos</p>
          <p className="panel-status">{folderCounts[openFolderId] ?? 0} files in this folder.</p>
          <Uploader
            eventId={eventId}
            call={call}
            subGalleryId={openFolderId}
            onUploaded={() => {
              photosNotifyRef.current?.();
              loadGallery(eventId).catch(() => undefined);
            }}
          />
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
          onDelete={
            session?.role === "owner"
              ? async (assetId) => {
                  await call(`/api/admin/events/${eventId}/media/${assetId}`, { method: "DELETE" });
                  await loadGallery(eventId);
                }
              : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="gallery-create">
      <GalleryBreadcrumbs clientName={eventId ? clientName : ""} clientId={clientId} eventId={eventId} />
      <header className="gallery-create-hero">
        <p className="gallery-create-kicker">Studio workflow</p>
        <h1>Create Client Gallery</h1>
        <p className="gallery-create-lead">This workflow creates a client record and prepares their gallery.</p>
      </header>

      {message && <p className="workflow-note workflow-note--success">{message}</p>}
      {error && <p className="workflow-note workflow-note--error" role="alert">{error}</p>}

      {!eventId && (
        <>
          <section className="workflow-card" aria-labelledby="new-client-gallery">
            <div className="workflow-card-head">
              <p>01</p>
              <h2 id="new-client-gallery">Create New Client &amp; Gallery</h2>
              <p className="workflow-copy">Add a new client and set up their gallery details.</p>
            </div>
            <form
              className="workflow-form"
              noValidate
              aria-busy={busy}
              onSubmit={(event) => {
                event.preventDefault();
                createNewClient(new FormData(event.currentTarget));
              }}
            >
              <fieldset className="workflow-group">
                <legend>Client details</legend>
                <div className="workflow-grid">
                  <label className="workflow-field">
                    <span>Client name <abbr title="required">*</abbr></span>
                    <input name="name" autoComplete="name" required aria-invalid={fieldErrors.name ? true : undefined} aria-describedby={fieldErrors.name ? "client-name-error" : undefined} />
                    {fieldErrors.name ? <small id="client-name-error">{fieldErrors.name}</small> : null}
                  </label>
                  <label className="workflow-field">
                    <span>Email <abbr title="required">*</abbr></span>
                    <input name="email" type="email" autoComplete="email" required aria-invalid={fieldErrors.email ? true : undefined} aria-describedby={fieldErrors.email ? "client-email-error" : undefined} />
                    {fieldErrors.email ? <small id="client-email-error">{fieldErrors.email}</small> : null}
                  </label>
                  <label className="workflow-field">
                    <span>Phone number</span>
                    <input name="phone" type="tel" autoComplete="tel" />
                  </label>
                  <label className="workflow-field workflow-span">
                    <span>Address</span>
                    <input name="address" autoComplete="street-address" />
                  </label>
                </div>
              </fieldset>
              <fieldset className="workflow-group">
                <legend>Wedding details</legend>
                <div className="workflow-grid">
                  <label className="workflow-field">
                    <span>Bride name</span>
                    <input name="brideName" autoComplete="off" />
                  </label>
                  <label className="workflow-field">
                    <span>Groom name</span>
                    <input name="groomName" autoComplete="off" />
                  </label>
                  <label className="workflow-field">
                    <span>Bride phone</span>
                    <input name="bridePhone" type="tel" autoComplete="off" />
                  </label>
                  <label className="workflow-field">
                    <span>Groom phone</span>
                    <input name="groomPhone" type="tel" autoComplete="off" />
                  </label>
                  <label className="workflow-field workflow-span">
                    <span>Gallery expiry date (optional)</span>
                    <input name="galleryExpiryDate" type="date" />
                  </label>
                </div>
              </fieldset>
              <button className="workflow-submit" type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create Client & Gallery"}
              </button>
            </form>
          </section>
          <section className="workflow-card workflow-card--existing" aria-labelledby="existing-client-gallery">
            <div className="workflow-card-head">
              <p>02</p>
              <h2 id="existing-client-gallery">Open Existing Client Gallery</h2>
              <p className="workflow-copy">Select an existing client to access their gallery.</p>
            </div>
            <div className="workflow-existing">
              <label className="workflow-field">
                <span>Search clients</span>
                <input
                  type="search"
                  value={clientQuery}
                  onChange={(event) => setClientQuery(event.target.value)}
                  placeholder="Search by name or email"
                  aria-controls="existing-client"
                />
              </label>
              <label className="workflow-field">
                <span>Client</span>
                <select id="existing-client" value={selectedExisting} onChange={(event) => setSelectedExisting(event.target.value)}>
                  <option value="">{clientsReady ? "Select a client…" : "Loading clients…"}</option>
                  {clientOptions.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name} · {client.email}
                    </option>
                  ))}
                </select>
                {clientsReady && clientQuery.trim() && clientOptions.length === 0 ? <small>No clients match that search.</small> : null}
                {clientsReady && !clientQuery.trim() && existingClients.length === 0 ? <small className="workflow-hint">No clients yet.</small> : null}
              </label>
              <button type="button" className="workflow-submit" disabled={!canOpenGallery || busy} onClick={() => attachExistingClient()}>
                {busy ? "Opening…" : "Open Gallery"}
              </button>
            </div>
          </section>
        </>
      )}

      {loginDetails?.clientId === clientId && (
        <section className="workflow-card credentials-card" aria-labelledby="client-login-details">
          <div className="credentials-head">
            <div>
              <p className="panel-kicker">Client login details</p>
              <h2 id="client-login-details">Share with {clientName || "your client"}</h2>
            </div>
            {loginDetails.temporaryPassword ? (
              <button
                type="button"
                className="credentials-copy-all"
                title="Copy all login details"
                aria-label="Copy all login details"
                onClick={() => {
                  const body = [
                    `Username: ${loginDetails.email}`,
                    `Temporary password: ${loginDetails.temporaryPassword}`,
                    `Client portal login URL: ${clientPortalLoginUrl()}`,
                  ].join("\n");
                  void navigator.clipboard.writeText(body).then(() => setCopyNote("Copied"));
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                  <rect x="9" y="9" width="11" height="11" rx="1.5" />
                  <path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" />
                </svg>
                <span>{copyNote === "Copied" ? "Copied" : "Copy all"}</span>
              </button>
            ) : null}
          </div>
          <p className="panel-status">
            Shown here for studio staff only. The client must set a new password at first sign-in. Do not store these details in
            Firestore or share them outside your team.
          </p>
          {loginDetails.notificationsQueued && (
            <p className="workflow-note workflow-note--success">Welcome email and WhatsApp notifications were also queued.</p>
          )}
          {loginDetails.temporaryPassword ? (
            <dl className="credentials-list">
              <div>
                <dt>Username</dt>
                <dd>
                  <code>{loginDetails.email}</code>
                </dd>
              </div>
              <div>
                <dt>Temporary password</dt>
                <dd>
                  <code>{loginDetails.temporaryPassword}</code>
                </dd>
              </div>
              <div>
                <dt>Client portal login URL</dt>
                <dd>
                  <code>{clientPortalLoginUrl()}</code>
                </dd>
              </div>
            </dl>
          ) : (
            <p className="workflow-note">
              The temporary password is no longer available in this browser session. It is never stored in Firestore.
            </p>
          )}
          {copyNote && copyNote !== "Copied" ? <p className="workflow-note">{copyNote}</p> : null}
        </section>
      )}

      {eventId && (
        <section className="workflow-card">
          <div className="panel-head" style={{ marginBottom: 12 }}>
            <div>
              <p className="gallery-create-kicker">{clientName}</p>
              <h2>Event folders</h2>
              <GalleryExpiryStatusPill galleryExpiryDate={galleryExpiryDate} />
            </div>
            {session?.role === "owner" && clientId && (
              <button type="button" className="panel-button-quiet panel-button--danger" onClick={() => setDeleteOpen(true)}>
                Delete client
              </button>
            )}
          </div>
          <div className="workflow-grid workflow-grid--expiry">
            <label className="workflow-field workflow-span">
              <span>Gallery expiry date (optional)</span>
              <input
                type="date"
                value={galleryExpiryDate}
                onChange={(e) => setGalleryExpiryDate(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="workflow-submit workflow-span"
              disabled={expiryBusy}
              onClick={() => {
                setExpiryBusy(true);
                call(`/api/admin/events/${eventId}`, {
                  method: "PATCH",
                  body: JSON.stringify({ galleryExpiryDate: galleryExpiryDate.trim() || null }),
                })
                  .then(() => setMessage("Gallery expiry updated."))
                  .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not save expiry."))
                  .finally(() => setExpiryBusy(false));
              }}
            >
              {expiryBusy ? "Saving…" : "Save expiry date"}
            </button>
          </div>
          <div className="workflow-grid">
            <label className="workflow-field">
              <span>Folder name</span>
              <input value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="Haldi, Wedding…" />
            </label>
            <label className="workflow-field">
              <span>Date</span>
              <input type="date" value={folderDate} onChange={(e) => setFolderDate(e.target.value)} />
            </label>
            <button type="button" className="workflow-submit workflow-span" onClick={() => addFolder().catch((reason) => setError(reason.message))}>
              Add folder
            </button>
          </div>
          <div className="folder-card-grid">
            {visibleFolders.map((folder) => (
              <article className="folder-card" key={folder.id}>
                <h3>{folder.name}</h3>
                <p className="panel-kicker">{folder.date || "—"}</p>
                <p>{folderCounts[folder.id] ?? 0} items</p>
                <div className="folder-actions" role="toolbar" aria-label={`${folder.name} actions`}>
                  <button type="button" onClick={() => setOpenFolderId(folder.id)}>
                    Upload
                  </button>
                  <button
                    type="button"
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
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm(`Delete folder "${folder.name}"? It must be empty.`)) return;
                      call(`/api/admin/events/${eventId}/sub-galleries/${folder.id}`, { method: "DELETE" })
                        .then(() => loadGallery(eventId))
                        .catch((reason) => setError(reason.message));
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </article>
            ))}
          </div>
          {visibleFolders.length === 0 && <p className="panel-status">Add folders for this client, then upload photos and videos.</p>}
        </section>
      )}

      {session?.role === "owner" && deleteOpen && clientId && (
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
    </div>
  );
}