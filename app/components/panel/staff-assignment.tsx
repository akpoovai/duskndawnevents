"use client";

import { useState } from "react";

type StaffAccount = {
  uid: string;
  name: string;
  email: string;
  role: "staff" | "owner";
};

type AssignedMember = StaffAccount & {
  membershipRole: "editor" | "owner";
};

type StaffAssignmentState = {
  assigned: AssignedMember[];
  available: StaffAccount[];
};

type Call = (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;

function labelFor(account: { name: string; email: string; uid: string }) {
  return account.name.trim() || account.email.trim() || account.uid;
}

export function StaffAssignment({
  eventId,
  assignment,
  call,
  onChanged,
  onMessage,
  onError,
}: {
  eventId: string;
  assignment: StaffAssignmentState;
  call: Call;
  onChanged: () => Promise<void>;
  onMessage: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [selectedUid, setSelectedUid] = useState("");
  const [busy, setBusy] = useState("");

  async function assign() {
    if (!selectedUid || busy) return;
    setBusy("assign");
    onError("");
    try {
      await call(`/api/admin/events/${eventId}/members/${selectedUid}`, {
        method: "PUT",
        body: JSON.stringify({ role: "editor" }),
      });
      setSelectedUid("");
      onMessage("Staff assigned to this event.");
      await onChanged();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not assign staff.");
    } finally {
      setBusy("");
    }
  }

  async function remove(uid: string, name: string) {
    if (busy) return;
    if (!window.confirm(`Remove ${name} from this event? They will no longer be able to upload photographs here.`)) return;
    setBusy(uid);
    onError("");
    try {
      await call(`/api/admin/events/${eventId}/members/${uid}`, { method: "DELETE" });
      onMessage("Staff removed from this event.");
      await onChanged();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not remove staff.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="client-gallery-card staff-assignment" aria-labelledby="staff-assignment-title">
      <header className="client-gallery-card-head">
        <div>
          <p className="panel-kicker">Owner only</p>
          <h2 id="staff-assignment-title">Staff assignment</h2>
          <p>Assign staff so they can upload and manage photographs for this event. Removing staff keeps their studio login.</p>
        </div>
      </header>

      {assignment.assigned.length === 0 ? (
        <p className="client-gallery-empty">No staff are assigned to this event yet.</p>
      ) : (
        <ul className="staff-assignment-list">
          {assignment.assigned.map((member) => {
            const name = labelFor(member);
            return (
              <li key={member.uid}>
                <div>
                  <strong>{name}</strong>
                  <p className="panel-kicker">
                    {member.email || "No email"} · {member.membershipRole === "owner" ? "Event owner access" : "Editor"}
                  </p>
                </div>
                <button
                  type="button"
                  className="panel-button-quiet"
                  disabled={busy === member.uid}
                  onClick={() => void remove(member.uid, name)}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="staff-assignment-form">
        <label className="panel-span">
          Assign staff
          <select
            value={selectedUid}
            onChange={(event) => setSelectedUid(event.target.value)}
            disabled={assignment.available.length === 0 || busy === "assign"}
          >
            <option value="">{assignment.available.length === 0 ? "No unassigned staff" : "Select staff"}</option>
            {assignment.available.map((account) => (
              <option key={account.uid} value={account.uid}>
                {labelFor(account)}
                {account.email ? ` · ${account.email}` : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="panel-button" type="button" disabled={!selectedUid || busy === "assign"} onClick={() => void assign()}>
          {busy === "assign" ? "Assigning…" : "Assign staff"}
        </button>
      </div>
    </section>
  );
}
