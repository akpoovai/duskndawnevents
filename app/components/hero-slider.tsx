"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { hero, slides } from "../content/site";

const HERO_IMAGE_SIZES = "100vw";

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

export function HeroSlider() {
  const [index, setIndex] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [readySlides, setReadySlides] = useState<ReadonlySet<number>>(() => new Set([0]));
  const startX = useRef<number | null>(null);
  const indexRef = useRef(0);
  const readyRef = useRef<ReadonlySet<number>>(new Set([0]));
  const count = slides.length;

  const visit = useCallback((slideIndex: number) => {
    if (readyRef.current.has(slideIndex)) return;
    const next = new Set(readyRef.current);
    next.add(slideIndex);
    readyRef.current = next;
    setReadySlides(next);
  }, []);

  const step = useCallback((delta: number) => {
    const nextIndex = (indexRef.current + delta + count) % count;
    visit(nextIndex);
    if (readyRef.current.has(nextIndex)) visit((nextIndex + 1) % count);
    indexRef.current = nextIndex;
    setIndex(nextIndex);
  }, [count, visit]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (reduced) return;

    let timer = 0;
    const start = () => {
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        step(1);
      }, hero.autoplayMs);
    };
    const onVisibility = () => {
      if (document.hidden) window.clearInterval(timer);
      else start();
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduced, step]);

  function onPointerDown(event: React.PointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest("button, a")) return;
    startX.current = event.clientX;
  }

  function onPointerUp(event: React.PointerEvent<HTMLElement>) {
    if (startX.current == null) return;
    const delta = event.clientX - startX.current;
    startX.current = null;
    if (delta > 48) step(-1);
    else if (delta < -48) step(1);
  }

  return (
    <section
      className="hero"
      aria-roledescription="carousel"
      aria-label="Featured photographs"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <div className="hero-slides">
        {slides.map((slide, slideIndex) => (
          <div
            key={slide.src}
            className={slideIndex === index ? "slide is-active" : "slide"}
            aria-hidden={slideIndex !== index}
          >
            {readySlides.has(slideIndex) ? (
              <Image
                src={slide.src}
                alt={slideIndex === index ? slide.alt : ""}
                fill
                preload={slideIndex === 0}
                fetchPriority={slideIndex === 0 ? "high" : "low"}
                loading={slideIndex === 0 ? undefined : "eager"}
                sizes={HERO_IMAGE_SIZES}
                className="hero-image"
                style={{
                  objectFit: "cover",
                  ["--hero-object-position" as string]: slide.position,
                  ["--hero-object-position-mobile" as string]: slide.positionMobile ?? slide.position,
                }}
                onLoad={() => {
                  if (slideIndex === indexRef.current) visit((slideIndex + 1) % count);
                }}
              />
            ) : null}
          </div>
        ))}
      </div>
      <div className="hero-overlay" aria-hidden="true" />

      <div className="hero-arrows">
        <button type="button" className="arrow" onClick={() => step(-1)} aria-label="Previous photograph">
          <Chevron direction="prev" />
        </button>
        <button type="button" className="arrow" onClick={() => step(1)} aria-label="Next photograph">
          <Chevron direction="next" />
        </button>
      </div>

      <div className="hero-copy">
        <h1>{hero.headline}</h1>
        <p>{hero.subtitle}</p>
      </div>
      <p className="visually-hidden" aria-live="polite">
        {slides[index].alt}
      </p>
    </section>
  );
}
