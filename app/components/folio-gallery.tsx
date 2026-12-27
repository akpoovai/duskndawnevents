"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LightboxImage } from "./lightbox-image";

type GalleryPhoto = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

function pack(photos: GalleryPhoto[], columns: number) {
  const heights = Array.from({ length: columns }, () => 0);
  const cols: GalleryPhoto[][] = Array.from({ length: columns }, () => []);
  const gutter = 0.04;

  for (const photo of photos) {
    let target = 0;
    for (let index = 1; index < columns; index += 1) {
      if (heights[index] < heights[target]) target = index;
    }
    cols[target].push(photo);
    heights[target] += photo.height / photo.width + gutter;
  }

  return cols;
}

export function FolioGallery({ photos }: { photos: GalleryPhoto[] }) {
  const [columns, setColumns] = useState(2);
  const [active, setActive] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const unbindSwipe = useRef<(() => void) | null>(null);
  const ignoreBackdropClick = useRef(false);
  const closeTimer = useRef(0);
  const photoCount = useRef(photos.length);
  photoCount.current = photos.length;

  useEffect(() => {
    const query = window.matchMedia("(max-width: 700px)");
    const apply = () => setColumns(query.matches ? 1 : 2);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (active === null) return;
    const frame = requestAnimationFrame(() => setOpen(true));
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [active, photos.length]);

  const attachDialog = useCallback((node: HTMLDivElement | null) => {
    unbindSwipe.current?.();
    unbindSwipe.current = null;
    if (!node) return;
    let startX: number | null = null;
    const onTouchStart = (event: TouchEvent) => {
      startX = event.changedTouches[0]?.clientX ?? event.touches[0]?.clientX ?? null;
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (startX === null) return;
      const endX = event.changedTouches[0]?.clientX ?? startX;
      const delta = endX - startX;
      startX = null;
      if (Math.abs(delta) < 48) return;
      ignoreBackdropClick.current = true;
      window.setTimeout(() => {
        ignoreBackdropClick.current = false;
      }, 400);
      const count = photoCount.current;
      if (count < 2) return;
      setActive((current) => (current === null ? current : (current + (delta > 0 ? -1 : 1) + count) % count));
    };
    node.addEventListener("touchstart", onTouchStart, { passive: true });
    node.addEventListener("touchend", onTouchEnd);
    unbindSwipe.current = () => {
      node.removeEventListener("touchstart", onTouchStart);
      node.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  function show(index: number, button?: HTMLButtonElement) {
    window.clearTimeout(closeTimer.current);
    if (button) opener.current = button;
    setActive((index + photos.length) % photos.length);
    setOpen(false);
  }

  function close() {
    setOpen(false);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setActive(null);
      opener.current?.focus();
    }, 220);
  }

  function step(direction: number) {
    setActive((current) => (current === null ? current : (current + direction + photos.length) % photos.length));
  }

  const photo = active === null ? null : photos[active];

  return (
    <>
      <div className="folio-gallery">
        {pack(photos, photos.length < 2 ? 1 : columns).map((column, columnIndex) => (
          <div key={columnIndex} className="folio-column">
            {column.map((item) => {
              const index = photos.indexOf(item);
              return (
                <figure key={item.src} className="folio-shot" style={{ aspectRatio: `${item.width} / ${item.height}` }}>
                  <button
                    type="button"
                    className="folio-open"
                    aria-label={item.alt ? `View photograph: ${item.alt}` : "View photograph"}
                    onClick={(event) => show(index, event.currentTarget)}
                  >
                    <Image
                      src={item.src}
                      alt={item.alt}
                      fill
                      unoptimized={item.src.startsWith("/api/")}
                      quality={90}
                      sizes={columns === 1 ? "92vw" : "46vw"}
                      style={{ objectFit: "cover", objectPosition: "center center" }}
                    />
                  </button>
                </figure>
              );
            })}
          </div>
        ))}
      </div>
      {photo && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={attachDialog}
              className={`folio-lightbox${open ? " is-open" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label={photo.alt || "Photograph"}
              onClick={() => {
                if (ignoreBackdropClick.current) {
                  ignoreBackdropClick.current = false;
                  return;
                }
                close();
              }}
            >
              <button
                type="button"
                className="folio-lightbox-close"
                aria-label="Close"
                autoFocus
                onClick={(event) => {
                  event.stopPropagation();
                  close();
                }}
              >
                ×
              </button>
              {photos.length > 1 ? (
                <button
                  type="button"
                  className="folio-lightbox-arrow folio-lightbox-arrow--prev"
                  aria-label="Previous photograph"
                  onClick={(event) => {
                    event.stopPropagation();
                    step(-1);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : null}
              <LightboxImage
                src={photo.src}
                alt={photo.alt}
                width={photo.width}
                height={photo.height}
                onClick={(event) => event.stopPropagation()}
              />
              {photos.length > 1 ? (
                <button
                  type="button"
                  className="folio-lightbox-arrow folio-lightbox-arrow--next"
                  aria-label="Next photograph"
                  onClick={(event) => {
                    event.stopPropagation();
                    step(1);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9.5 5.5 16 12l-6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
