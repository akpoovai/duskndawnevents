"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SelectedWorkFrame } from "../content/site";
import { LightboxImage } from "./lightbox-image";

const frameRatio = {
  landscape: 239 / 360,
  portrait: 3 / 2,
} as const;

const frameAspect = {
  landscape: "360 / 239",
  portrait: "2 / 3",
} as const;

function pack(frames: SelectedWorkFrame[], columns: number) {
  const heights = Array.from({ length: columns }, () => 0);
  const cols: SelectedWorkFrame[][] = Array.from({ length: columns }, () => []);
  const gutter = columns === 2 ? 0.065 : 0.044;

  for (const frame of frames) {
    let target = 0;
    for (let index = 1; index < columns; index += 1) {
      if (heights[index] < heights[target]) target = index;
    }
    cols[target].push(frame);
    heights[target] += frameRatio[frame.orientation] + gutter;
  }

  return cols;
}

type GalleryPhoto = SelectedWorkFrame & { src: string; width: number; height: number };

export function WorksMasonry({ frames }: { frames: SelectedWorkFrame[] }) {
  const [columns, setColumns] = useState(4);
  const [active, setActive] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const unbindSwipe = useRef<(() => void) | null>(null);
  const ignoreBackdropClick = useRef(false);
  const closeTimer = useRef(0);
  const photoCount = useRef(0);
  const photos = useMemo(
    () =>
      frames.filter(
        (frame): frame is GalleryPhoto => Boolean(frame.src) && typeof frame.width === "number" && typeof frame.height === "number",
      ),
    [frames],
  );
  photoCount.current = photos.length;

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const apply = () => setColumns(query.matches ? 2 : 4);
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
      <div className="works-grid">
        {pack(frames, columns).map((column, columnIndex) => (
          <div key={columnIndex} className="works-column">
            {column.map((frame, index) => (
              <figure
                key={frame.src ?? `empty-${columnIndex}-${index}`}
                className="work"
                style={{ aspectRatio: frameAspect[frame.orientation] }}
              >
                {frame.src ? (
                  <button
                    type="button"
                    className="work-open"
                    aria-label={frame.alt ? `View photograph: ${frame.alt}` : "View photograph"}
                    onClick={(event) => show(frames.indexOf(frame) >= 0 ? photos.indexOf(frame as GalleryPhoto) : 0, event.currentTarget)}
                  >
                    <Image
                      src={frame.src}
                      alt={frame.alt ?? ""}
                      fill
                      sizes={columns === 2 ? "46vw" : "25vw"}
                      style={{ objectFit: "cover", objectPosition: frame.position ?? "center center" }}
                    />
                  </button>
                ) : null}
              </figure>
            ))}
          </div>
        ))}
      </div>
      {photo && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={attachDialog}
              className={`works-lightbox${open ? " is-open" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label={photo.alt || "Selected photograph"}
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
                className="works-lightbox-close"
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
                  className="works-lightbox-arrow works-lightbox-arrow--prev"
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
                alt={photo.alt ?? ""}
                width={photo.width}
                height={photo.height}
                onClick={(event) => event.stopPropagation()}
              />
              {photos.length > 1 ? (
                <button
                  type="button"
                  className="works-lightbox-arrow works-lightbox-arrow--next"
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
