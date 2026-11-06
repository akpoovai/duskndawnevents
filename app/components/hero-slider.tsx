"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { hero, slides } from "../content/site";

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
  const startX = useRef<number | null>(null);
  const count = slides.length;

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
        setIndex((current) => (current + 1) % count);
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
  }, [count, reduced]);

  function step(delta: number) {
    setIndex((current) => (current + delta + count) % count);
  }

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
            <Image
              src={slide.src}
              alt={slideIndex === index ? slide.alt : ""}
              fill
              priority={slideIndex === 0}
              sizes="(max-width: 800px) 1400px, 100vw"
              className="hero-image"
              style={{ objectFit: "cover", objectPosition: slide.position }}
            />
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
