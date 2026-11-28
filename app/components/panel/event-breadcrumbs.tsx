import Link from "next/link";

export function EventBreadcrumbs({
  clientName,
  eventName,
  eventId,
  folderName,
}: {
  clientName: string;
  eventName: string;
  eventId: string;
  folderName?: string;
}) {
  return (
    <nav className="panel-breadcrumbs" aria-label="Breadcrumb">
      <Link href="/admin">Admin</Link>
      <span>/</span>
      <Link href="/admin/events">Events</Link>
      <span>/</span>
      <Link href={`/admin/events/${eventId}`}>{clientName}</Link>
      <span>/</span>
      {folderName ? (
        <>
          <Link href={`/admin/events/${eventId}`}>{eventName}</Link>
          <span>/</span>
          <span aria-current="page">{folderName}</span>
        </>
      ) : (
        <span aria-current="page">{eventName}</span>
      )}
    </nav>
  );
}