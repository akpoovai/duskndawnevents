"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePortalContext } from "../../../components/panel/portal";
import "./portfolio-management.css";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type CoverRow = {
  id: string;
  group: "portfolio" | "package";
  label: string;
  src: string;
  alt: string;
  custom: boolean;
  updatedAt: number;
};

type CategorySummary = {
  slug: string;
  label: string;
  title: string;
  photoCount: number;
};

type GalleryPhoto = {
  id: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  custom: boolean;
};

type UploadRow = {
  id: string;
  name: string;
  progress: number;
  status: "uploading" | "done" | "error";
  file?: File;
};

export default function PortfolioManagementPage() {
  const { call, session } = usePortalContext();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadQueueRef = useRef<File[]>([]);
  const drainingRef = useRef(false);
  const [rows, setRows] = useState<CoverRow[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GalleryPhoto | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const loadCovers = useCallback(async () => {
    const data = (await call("/api/admin/site-covers")) as unknown;
    setRows(Array.isArray(data) ? (data as CoverRow[]) : []);
  }, [call]);

  const loadCategories = useCallback(async () => {
    const data = (await call("/api/admin/portfolio-photos")) as unknown;
    return Array.isArray(data) ? (data as CategorySummary[]) : [];
  }, [call]);

  const loadPhotos = useCallback(
    async (slug: string) => {
      if (!slug) return;
      setPhotosLoading(true);
      try {
        const data = (await call(`/api/admin/portfolio-photos?slug=${encodeURIComponent(slug)}`)) as {
          photos?: GalleryPhoto[];
        };
        setPhotos(Array.isArray(data.photos) ? data.photos : []);
      } finally {
        setPhotosLoading(false);
      }
    },
    [call],
  );

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    setError("");
    Promise.all([loadCovers(), loadCategories()])
      .then(([, list]) => {
        setCategories(list);
        setSelectedSlug((current) => current || list[0]?.slug || "");
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load portfolio management."))
      .finally(() => setLoading(false));
  }, [session, loadCovers, loadCategories]);

  useEffect(() => {
    if (!session || !selectedSlug) return;
    loadPhotos(selectedSlug).catch((reason) =>
      setError(reason instanceof Error ? reason.message : "Could not load portfolio photographs."),
    );
  }, [session, selectedSlug, loadPhotos]);

  function chooseCover(sectionId: string, file: File | undefined) {
    setMessage("");
    setError("");
    setFiles((current) => {
      const next = { ...current };
      if (file) next[sectionId] = file;
      else delete next[sectionId];
      return next;
    });
    setPreviews((current) => {
      const previous = current[sectionId];
      if (previous) URL.revokeObjectURL(previous);
      const next = { ...current };
      if (file) next[sectionId] = URL.createObjectURL(file);
      else delete next[sectionId];
      return next;
    });
  }

  async function saveCover(sectionId: string) {
    const file = files[sectionId];
    if (!file) {
      setError("Choose a photograph before saving.");
      return;
    }
    setBusyId(sectionId);
    setError("");
    setMessage("");
    try {
      const started = (await call("/api/admin/site-covers", {
        method: "POST",
        body: JSON.stringify({
          action: "presign",
          sectionId,
          contentType: file.type,
          size: file.size,
        }),
      })) as { uploadUrl?: string; key?: string };
      if (!started.uploadUrl || !started.key) throw new Error("The photograph could not be uploaded.");
      const uploaded = await fetch(started.uploadUrl, {
        method: "PUT",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!uploaded.ok) throw new Error("The photograph could not be uploaded.");
      await call("/api/admin/site-covers", {
        method: "POST",
        body: JSON.stringify({ action: "complete", sectionId, key: started.key }),
      });
      chooseCover(sectionId, undefined);
      await loadCovers();
      setMessage("Cover photo saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The cover photo could not be saved.");
    } finally {
      setBusyId("");
    }
  }

  function putWithProgress(url: string, file: File, contentType: string, onProgress: (value: number) => void) {
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("content-type", contentType);
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        onProgress(Math.round((event.loaded / event.total) * 100));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error("The photograph could not be uploaded."));
      };
      xhr.onerror = () => reject(new Error("The photograph could not be uploaded."));
      xhr.send(file);
    });
  }

  const uploadOneFile = useCallback(
    async (file: File, rowId: string) => {
      const slug = selectedSlug;
      if (!slug) return false;
      const started = (await call("/api/admin/portfolio-photos", {
        method: "POST",
        body: JSON.stringify({
          action: "presign",
          slug,
          contentType: file.type,
          size: file.size,
        }),
      })) as { uploadUrl?: string; key?: string };
      if (!started.uploadUrl || !started.key) throw new Error("The photograph could not be uploaded.");
      await putWithProgress(started.uploadUrl, file, file.type, (progress) => {
        setUploads((current) =>
          current.map((item) => (item.id === rowId ? { ...item, progress, status: "uploading" } : item)),
        );
      });
      await call("/api/admin/portfolio-photos", {
        method: "POST",
        body: JSON.stringify({ action: "complete", slug, key: started.key }),
      });
      setUploads((current) =>
        current.map((item) => (item.id === rowId ? { ...item, progress: 100, status: "done", file: undefined } : item)),
      );
      return true;
    },
    [call, selectedSlug],
  );

  const drainUploadQueue = useCallback(async () => {
    if (drainingRef.current || !selectedSlug) return;
    drainingRef.current = true;
    setUploadingGallery(true);
    setError("");
    let saved = 0;
    try {
      while (uploadQueueRef.current.length > 0) {
        const file = uploadQueueRef.current.shift();
        if (!file) continue;
        const rowId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setUploads((current) => [...current, { id: rowId, name: file.name, progress: 0, status: "uploading", file }]);
        try {
          const ok = await uploadOneFile(file, rowId);
          if (ok) saved += 1;
        } catch {
          setUploads((current) =>
            current.map((item) => (item.id === rowId ? { ...item, status: "error" } : item)),
          );
        }
      }
      await loadPhotos(selectedSlug);
      if (saved > 0) {
        setMessage(`${saved} photograph${saved === 1 ? "" : "s"} added to ${selectedSlug}.`);
      }
    } finally {
      drainingRef.current = false;
      setUploadingGallery(false);
    }
  }, [loadPhotos, selectedSlug, uploadOneFile]);

  function enqueueGalleryFiles(fileList: FileList | null) {
    if (!fileList?.length || !selectedSlug) return;
    const accepted = Array.from(fileList).filter((file) => IMAGE_TYPES.has(file.type));
    if (accepted.length === 0) {
      setError("Choose JPEG, PNG or WebP photographs.");
      return;
    }
    if (accepted.length < fileList.length) {
      setError("Some files were skipped. Only JPEG, PNG and WebP are supported.");
    } else {
      setError("");
    }
    setMessage("");
    uploadQueueRef.current.push(...accepted);
    if (fileInputRef.current) fileInputRef.current.value = "";
    void drainUploadQueue();
  }

  async function retryFailedUpload(row: UploadRow) {
    if (!row.file || uploadingGallery || !selectedSlug) return;
    setUploads((current) =>
      current.map((item) => (item.id === row.id ? { ...item, status: "uploading", progress: 0 } : item)),
    );
    try {
      await uploadOneFile(row.file, row.id);
      await loadPhotos(selectedSlug);
      setMessage("Photograph uploaded.");
    } catch (reason) {
      setUploads((current) => current.map((item) => (item.id === row.id ? { ...item, status: "error" } : item)));
      setError(reason instanceof Error ? reason.message : "The photograph could not be uploaded.");
    }
  }

  async function confirmDeletePhoto() {
    if (!deleteTarget || !selectedSlug) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await call("/api/admin/portfolio-photos", {
        method: "POST",
        body: JSON.stringify({ action: "delete", slug: selectedSlug, photoId: deleteTarget.id }),
      });
      await loadPhotos(selectedSlug);
      setMessage("Photograph removed.");
      setDeleteTarget(null);
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "The photograph could not be removed.");
    } finally {
      setDeleteBusy(false);
    }
  }

  const portfolioCovers = rows.filter((row) => row.group === "portfolio");
  const packageCovers = rows.filter((row) => row.group === "package");
  const activeCategory = categories.find((category) => category.slug === selectedSlug);
  const deleteCategoryLabel = activeCategory?.label ?? "this category";

  return (
    <div className="cover-board">
      <header className="cover-header">
        <p className="cover-kicker">Website</p>
        <h1>Portfolio Management</h1>
        <p className="cover-lead">
          Upload or remove photographs in each public Portfolio category. Category titles and descriptions stay unchanged. Cover photos for portfolio
          categories and Packages &amp; Services are managed below.
        </p>
      </header>
      {error ? (
        <p className="panel-error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? <p className="panel-status">{message}</p> : null}
      {loading ? <p className="panel-status">Loading portfolio management…</p> : null}
      {!loading ? (
        <>
          <section className="gallery-board">
            <div className="gallery-board-head gallery-board-head--add">
              <div>
                <h2>Portfolio photographs</h2>
                <p>Choose a category, then upload or delete photographs shown on the public Portfolio pages.</p>
              </div>
              <div className="gallery-add-wrap">
                <input
                  ref={fileInputRef}
                  className="gallery-file-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={uploadingGallery || !selectedSlug}
                  onChange={(event) => enqueueGalleryFiles(event.currentTarget.files)}
                />
                <button
                  type="button"
                  className="gallery-add-photos"
                  disabled={uploadingGallery || !selectedSlug}
                  onClick={() => fileInputRef.current?.click()}
                >
                  + Add Photos
                </button>
              </div>
            </div>
            <div className="gallery-category-tabs" role="tablist" aria-label="Portfolio categories">
              {categories.map((category) => (
                <button
                  key={category.slug}
                  type="button"
                  role="tab"
                  aria-selected={selectedSlug === category.slug}
                  className={selectedSlug === category.slug ? "is-active" : ""}
                  onClick={() => setSelectedSlug(category.slug)}
                >
                  {category.label}
                </button>
              ))}
            </div>
            {activeCategory ? (
              <p className="gallery-category-title">
                {activeCategory.title} <span>({photos.length} visible)</span>
              </p>
            ) : null}
            {uploads.length > 0 ? (
              <ul className="gallery-upload-progress">
                {uploads.map((row) => (
                  <li key={row.id}>
                    <span>{row.name}</span>
                    <span className="gallery-upload-status">
                      {row.status === "error" ? (
                        <>
                          Failed
                          {row.file ? (
                            <button type="button" className="gallery-upload-retry" onClick={() => retryFailedUpload(row)}>
                              Retry
                            </button>
                          ) : null}
                        </>
                      ) : row.status === "done" ? (
                        "Saved"
                      ) : (
                        `${row.progress}%`
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {uploadingGallery ? <p className="panel-status">Uploading photographs…</p> : null}
            {photosLoading ? <p className="panel-status">Loading photographs…</p> : null}
            {!photosLoading ? (
              <div className="gallery-grid">
                {photos.map((photo) => (
                  <article className="gallery-card" key={photo.id}>
                    <figure>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.custom ? `${photo.src}?v=admin` : photo.src} alt={photo.alt} />
                      <button
                        type="button"
                        className="gallery-bin"
                        aria-label="Delete photograph"
                        disabled={Boolean(deleteTarget) || uploadingGallery}
                        onClick={() => {
                          setDeleteError("");
                          setDeleteTarget(photo);
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                          <path d="M4 7h16" />
                          <path d="M9 7V5h6v2" />
                          <path d="M6 7l1 14h10l1-14" />
                          <path d="M10 11v6" />
                          <path d="M14 11v6" />
                        </svg>
                      </button>
                    </figure>
                    <p className="gallery-card-meta">{photo.custom ? "Uploaded photograph" : "Built-in photograph"}</p>
                  </article>
                ))}
              </div>
            ) : null}
          </section>
          <CoverGroup
            title="Portfolio cover photos"
            rows={portfolioCovers}
            previews={previews}
            files={files}
            busyId={busyId}
            onChoose={chooseCover}
            onSave={saveCover}
          />
          <CoverGroup
            title="Packages & Services cover photos"
            rows={packageCovers}
            previews={previews}
            files={files}
            busyId={busyId}
            onChoose={chooseCover}
            onSave={saveCover}
          />
        </>
      ) : null}

      {deleteTarget ? (
        <div className="dialog gallery-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="gallery-delete-title">
          <div className="panel-card panel-card--danger">
            <h2 id="gallery-delete-title">Remove photograph?</h2>
            <figure className="gallery-delete-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={deleteTarget.custom ? `${deleteTarget.src}?v=admin` : deleteTarget.src}
                alt={deleteTarget.alt}
              />
            </figure>
            <p>
              This photograph will be removed from the public <strong>{deleteCategoryLabel}</strong> portfolio
              {deleteTarget.custom ? " and deleted from storage." : " (built-in photograph hidden from the public page)."}
            </p>
            {deleteError ? (
              <p className="panel-error" role="alert">
                {deleteError}
              </p>
            ) : null}
            <div className="dialog-actions">
              <button className="panel-button panel-button--danger" type="button" disabled={deleteBusy} onClick={confirmDeletePhoto}>
                {deleteBusy ? "Deleting…" : "Delete"}
              </button>
              <button
                className="panel-button-quiet"
                type="button"
                disabled={deleteBusy}
                onClick={() => {
                  if (!deleteBusy) setDeleteTarget(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CoverGroup({
  title,
  rows,
  previews,
  files,
  busyId,
  onChoose,
  onSave,
}: {
  title: string;
  rows: CoverRow[];
  previews: Record<string, string>;
  files: Record<string, File>;
  busyId: string;
  onChoose: (sectionId: string, file: File | undefined) => void;
  onSave: (sectionId: string) => void;
}) {
  return (
    <section className="cover-group">
      <h2>{title}</h2>
      <div className="cover-grid">
        {rows.map((row) => (
          <article className="cover-card" key={row.id}>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previews[row.id] || (row.custom ? `${row.src}?v=${row.updatedAt}` : row.src)} alt={row.alt} />
            </figure>
            <h3>{row.label}</h3>
            <label className="cover-file">
              <span>Replace cover photo</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => onChoose(row.id, event.currentTarget.files?.[0])} />
            </label>
            {previews[row.id] ? <p className="panel-status">Preview ready. Save to publish this photograph.</p> : null}
            <button type="button" className="panel-button" disabled={!files[row.id] || busyId === row.id} onClick={() => onSave(row.id)}>
              {busyId === row.id ? "Saving…" : "Save cover photo"}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}