"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { MediaGrid, type MediaRecord } from "../../../../components/panel/media-grid";
import { usePortalContext } from "../../../../components/panel/portal";
import { Uploader } from "../../../../components/panel/uploader";

type StudioEvent = {
  id: string;
  clientId: string;
  clientName: string;
  name: string;
  type: string;
  date: string;
  startTime: string;
  location: string;
  contactPhone: string;
  notes: string;
  status: string;
  totalAmount: number;
  advancePayment: number;
  pendingBalance: number;
  team: { role: string; name: string }[];
  selectionLimit: number;
  selectionEnabled: boolean;
  downloadsEnabled: boolean;
  selectionsLocked: boolean;
  selectionCount: number;
  lastSubmittedAt: number | null;
  selectionDeadline: string;
  updatedAt: number;
};

export default function EventDetailPage() {
  const params = useParams<{ eventId: string }>();
  const router = useRouter();
  const { call, session } = usePortalContext();
  const [event, setEvent] = useState<StudioEvent | null>(null);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    const [detail, clientData] = await Promise.all([
      call(`/api/admin/events/${params.eventId}`),
      call("/api/admin/clients"),
    ]);
    setEvent(detail.event as StudioEvent);
    setMedia((detail.media as MediaRecord[]) ?? []);
    setClients(clientData as unknown as { id: string; name: string }[]);
  }, [call, params.eventId]);

  useEffect(() => {
    if (!session) return;
    load().catch((reason) => setError(reason.message));
  }, [session, load]);

  async function save(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!event) return;
    const form = new FormData(formEvent.currentTarget);
    const team = event.team.map((member, index) => ({
      role: String(form.get(`role-${index}`) ?? member.role),
      name: String(form.get(`name-${index}`) ?? member.name),
    })).filter((member) => member.name);
    const extraName = String(form.get("newTeamName") ?? "");
    if (extraName) team.push({ role: String(form.get("newTeamRole") ?? "other"), name: extraName });
    try {
      const updated = await call(`/api/admin/events/${event.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clientId: form.get("clientId"),
          name: form.get("name"),
          type: form.get("type"),
          date: form.get("date"),
          startTime: String(form.get("startTime") ?? "").slice(0, 5),
          location: form.get("location"),
          contactPhone: form.get("contactPhone"),
          notes: form.get("notes"),
          status: form.get("status"),
          totalAmount: Number(form.get("totalAmount")),
          advancePayment: Number(form.get("advancePayment")),
          selectionLimit: Number(form.get("selectionLimit")),
          selectionDeadline: form.get("selectionDeadline") || "",
          selectionEnabled: form.get("selectionEnabled") === "on",
          downloadsEnabled: form.get("downloadsEnabled") === "on",
          selectionsLocked: event.selectionsLocked,
          team,
        }),
      });
      setEvent(updated as unknown as StudioEvent);
      setMessage("Event saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the event.");
    }
  }

  if (!event) return <p className={error ? "panel-error" : "panel-status"}>{error || "Loading event…"}</p>;
  const balance = Math.max(0, Math.round((Number(event.totalAmount) - Number(event.advancePayment)) * 100) / 100);

  return (
    <>
      <header className="panel-head">
        <div>
          <p className="panel-kicker">{event.clientName}</p>
          <h1>{event.name}</h1>
        </div>
        <button className="panel-button-quiet" onClick={() => setConfirmDelete(true)}>Delete event</button>
      </header>
      <form className="panel-form" key={event.updatedAt} onSubmit={save}>
        <label>Event name<input name="name" defaultValue={event.name} required /></label>
        <label>Type<input name="type" defaultValue={event.type} required /></label>
        <label>Client
          <select name="clientId" defaultValue={event.clientId}>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
        </label>
        <label>Date<input name="date" type="date" defaultValue={event.date} required /></label>
        <label>Start<input name="startTime" type="time" defaultValue={event.startTime} /></label>
        <label>Location<input name="location" defaultValue={event.location} /></label>
        <label>Phone<input name="contactPhone" defaultValue={event.contactPhone} /></label>
        <label>Status
          <select name="status" defaultValue={event.status}>
            <option>pending</option><option>confirmed</option><option>completed</option><option>cancelled</option>
          </select>
        </label>
        <label>Total<input name="totalAmount" type="number" min="0" step="0.01" defaultValue={event.totalAmount} /></label>
        <label>Advance<input name="advancePayment" type="number" min="0" step="0.01" defaultValue={event.advancePayment} /></label>
        <p className="panel-status">Pending balance: {balance.toFixed(2)}</p>
        <label>Selection limit<input name="selectionLimit" type="number" min="1" defaultValue={event.selectionLimit} /></label>
        <label>Deadline<input name="selectionDeadline" type="date" defaultValue={event.selectionDeadline} /></label>
        <label><input name="selectionEnabled" type="checkbox" defaultChecked={event.selectionEnabled} /> Selection open</label>
        <label><input name="downloadsEnabled" type="checkbox" defaultChecked={event.downloadsEnabled} /> Downloads enabled</label>
        <label className="panel-span">Notes<textarea name="notes" defaultValue={event.notes} /></label>
        {event.team.map((member, index) => (
          <div className="panel-span panel-form" key={`${member.role}-${index}`}>
            <label>Role
              <select name={`role-${index}`} defaultValue={member.role}>
                <option value="photographer">Photographer</option>
                <option value="videographer">Videographer</option>
                <option value="drone">Drone operator</option>
                <option value="assistant">Assistant</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>Name<input name={`name-${index}`} defaultValue={member.name} /></label>
          </div>
        ))}
        <label>Add role
          <select name="newTeamRole" defaultValue="photographer">
            <option value="photographer">Photographer</option>
            <option value="videographer">Videographer</option>
            <option value="drone">Drone operator</option>
            <option value="assistant">Assistant</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>Add name<input name="newTeamName" /></label>
        <button className="panel-button">Save event</button>
      </form>
      <section className="panel-section">
        <p className="panel-kicker">Selections</p>
        <p>{event.selectionCount} selected · limit {event.selectionLimit} · {Math.max(0, event.selectionLimit - event.selectionCount)} remaining</p>
        <p>{event.selectionsLocked ? "Submitted and locked" : "Open for the client"}{event.lastSubmittedAt ? ` · last submitted ${new Date(event.lastSubmittedAt).toLocaleString()}` : ""}</p>
        {event.selectionsLocked && <button className="panel-button-quiet" onClick={() => call(`/api/admin/events/${event.id}`, { method: "POST" }).then(() => load())}>Unlock selection</button>}
      </section>
      {message && <p className="panel-success">{message}</p>}
      {error && <p className="panel-error">{error}</p>}
      <Uploader eventId={event.id} call={call} onUploaded={() => load().catch(() => undefined)} />
      <h2>Gallery</h2>
      {media.length === 0 && <p className="panel-status">No finished photographs yet.</p>}
      <MediaGrid
        items={media}
        call={call}
        downloads
        onDelete={async (assetId) => {
          await call(`/api/admin/events/${event.id}/media/${assetId}`, { method: "DELETE" });
          await load();
        }}
      />
      {confirmDelete && (
        <div className="dialog">
          <div className="panel-card">
            <h2>Delete this event?</h2>
            <p>The gallery, selections, and stored files for this event will be removed.</p>
            <button className="panel-button" onClick={async () => { await call(`/api/admin/events/${event.id}`, { method: "DELETE" }); router.push("/admin/events"); }}>Delete event</button>
            <button className="panel-button-quiet" onClick={() => setConfirmDelete(false)}>Keep event</button>
          </div>
        </div>
      )}
    </>
  );
}
