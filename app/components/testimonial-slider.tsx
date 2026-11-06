"use client";

import { useEffect, useRef, useState } from "react";
import { testimonials } from "../content/site";

function Chevron({ direction }: { direction: "prev" | "next" }) {
  return (
    <svg viewBox="0 0 34 34" aria-hidden="true">
      <path
        d={direction === "prev" ? "M21 7.5 L12 17 L21 26.5" : "M13 7.5 L22 17 L13 26.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

function chunk<T>(items: T[], size: number) {
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    pages.push(items.slice(index, index + size));
  }
  return pages;
}

export function TestimonialSlider() {
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(3);
  const [reduced, setReduced] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const pages = chunk(testimonials.quotes, perPage);
  const pageCount = Math.max(1, pages.length);
  const safePage = ((page % pageCount) + pageCount) % pageCount;

  useEffect(() => {
    const width = window.matchMedia("(max-width: 900px)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const applyWidth = () => setPerPage(width.matches ? 1 : 3);
    const applyMotion = () => setReduced(motion.matches);
    applyWidth();
    applyMotion();
    width.addEventListener("change", applyWidth);
    motion.addEventListener("change", applyMotion);
    return () => {
      width.removeEventListener("change", applyWidth);
      motion.removeEventListener("change", applyMotion);
    };
  }, []);

  function step(delta: number) {
    setPage((current) => (current + delta + pageCount) % pageCount);
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse") return;
    drag.current = { x: event.clientX, y: event.clientY };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      drag.current = { x: event.clientX, y: event.clientY };
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    drag.current = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    step(dx < 0 ? 1 : -1);
  }

  return (
    <div className="quotes-panel">
      <div className="quotes-top">
        <p className="quote-label">{testimonials.eyebrow}</p>
        <div className="quote-nav">
          <button type="button" onClick={() => step(-1)} aria-label="Previous testimonials">
            <Chevron direction="prev" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next testimonials">
            <Chevron direction="next" />
          </button>
        </div>
      </div>
      <div
        className="quotes-viewport"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <div
          className="quotes-track"
          style={{
            ["--pages" as string]: pageCount,
            width: `${pageCount * 100}%`,
            transform: `translate3d(-${(safePage * 100) / pageCount}%, 0, 0)`,
            transition: reduced ? "none" : undefined,
          }}
        >
          {pages.map((group, index) => (
            <div key={group[0]?.names ?? index} className="quote-grid" aria-hidden={index !== safePage}>
              {group.map((item) => (
                <figure key={item.names} className="quote">
                  <blockquote>
                    <p>{item.quote}</p>
                  </blockquote>
                  <figcaption>{item.names}</figcaption>
                </figure>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
