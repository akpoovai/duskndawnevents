"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { SelectedWorkFrame } from "../content/site";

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

export function WorksMasonry({ frames }: { frames: SelectedWorkFrame[] }) {
  const [columns, setColumns] = useState(4);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const apply = () => setColumns(query.matches ? 2 : 4);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return (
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
                <Image
                  src={frame.src}
                  alt={frame.alt ?? ""}
                  fill
                  sizes={columns === 2 ? "46vw" : "25vw"}
                  style={{ objectFit: "cover", objectPosition: frame.position ?? "center center" }}
                />
              ) : null}
            </figure>
          ))}
        </div>
      ))}
    </div>
  );
}
