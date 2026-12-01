import "server-only";

import { listEvents } from "../platform";
import { listSubGalleries } from "./sub-galleries";
import { listAdminReminders } from "./admin-reminders";
import { processDueReminders, unreadNotificationCount } from "./admin-notifications";

export type CalendarEventEntry = {
  kind: "event";
  id: string;
  eventId: string;
  clientId: string;
  clientName: string;
  name: string;
  type: string;
  date: string;
  venue: string;
  location: string;
  status: string;
  startTime: string;
};

export type CalendarFolderEntry = {
  kind: "folder";
  id: string;
  eventId: string;
  clientId: string;
  clientName: string;
  folderId: string;
  name: string;
  date: string;
  status: string;
};

export type CalendarReminderEntry = {
  kind: "reminder";
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  status: string;
  notifyAt: number;
};

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function getCalendarData(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Month must be YYYY-MM.");
  await processDueReminders();
  const events = (await listEvents()).filter((event) => event.status !== "cancelled" && !event.archived);
  const eventEntries: CalendarEventEntry[] = [];
  const folderEntries: CalendarFolderEntry[] = [];

  for (const event of events) {
    if (event.date.startsWith(month)) {
      eventEntries.push({
        kind: "event",
        id: `event-${event.id}`,
        eventId: event.id,
        clientId: event.clientId,
        clientName: event.clientName,
        name: event.name,
        type: event.type,
        date: event.date,
        venue: event.venue,
        location: event.location,
        status: event.status,
        startTime: event.startTime,
      });
    }
    const folders = await listSubGalleries(event.id, { ensureDefault: false });
    for (const folder of folders) {
      if (folder.date && folder.date.startsWith(month)) {
        folderEntries.push({
          kind: "folder",
          id: `folder-${event.id}-${folder.id}`,
          eventId: event.id,
          clientId: event.clientId,
          clientName: event.clientName,
          folderId: folder.id,
          name: folder.name,
          date: folder.date,
          status: event.status,
        });
      }
    }
  }

  const reminders = (await listAdminReminders(month)).map(
    (row): CalendarReminderEntry => ({
      kind: "reminder",
      id: row.id,
      title: row.title,
      description: row.description,
      date: row.date,
      time: row.time,
      status: row.status,
      notifyAt: row.notifyAt,
    }),
  );

  return {
    month,
    events: eventEntries,
    folders: folderEntries,
    reminders,
  };
}

export async function getCalendarSummary() {
  await processDueReminders();
  const today = todayKey();
  const month = today.slice(0, 7);
  const data = await getCalendarData(month);
  const allReminders = await listAdminReminders();
  const now = Date.now();

  const todayEvents = [...data.events, ...data.folders].filter((row) => row.date === today);
  const todayReminders = allReminders.filter((row) => row.date === today && row.status === "active");
  const upcomingReminders = allReminders
    .filter((row) => row.status === "active" && row.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.notifyAt - b.notifyAt)
    .slice(0, 5);
  const overdueReminders = allReminders.filter((row) => row.status === "active" && row.notifyAt < now && row.date < today);
  const unread = await unreadNotificationCount();

  return {
    today,
    todayEvents,
    todayReminders,
    upcomingReminders,
    overdueReminders,
    unreadNotifications: unread,
  };
}