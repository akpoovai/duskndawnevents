import Link from "next/link";

export function GalleryBreadcrumbs({
  clientName,
  clientId,
  eventId,
  folderName,
}: {
  clientName: string;
  clientId?: string;
  eventId?: string;
  folderName?: string;
}) {
  const clientHref = clientId && eventId ? `/admin/create-gallery?clientId=${encodeURIComponent(clientId)}&eventId=${encodeURIComponent(eventId)}` : "/admin/create-gallery";
  return (
    <nav className="panel-breadcrumbs" aria-label="Breadcrumb">
      <Link href="/admin">Admin</Link>
      <span>/</span>
      <Link href="/admin/create-gallery">Create Client Gallery</Link>
      {clientName ? (
        <>
          <span>/</span>
          {folderName ? (
            <>
              <Link href={clientHref}>{clientName}</Link>
              <span>/</span>
              <span aria-current="page">{folderName}</span>
            </>
          ) : (
            <span aria-current="page">{clientName}</span>
          )}
        </>
      ) : null}
    </nav>
  );
}