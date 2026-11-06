"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type GalleryPhoto = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

function pack(photos: GalleryPhoto[], columns: number) {
  const heights = Array.from({ length: columns }, () => 0);
  const cols: GalleryPhoto[][] = Array.from({ length: columns }, () => []);
  const gutter = columns === 2 ? 0.06 : 0.033;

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
  const [columns, setColumns] = useState(3);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const apply = () => setColumns(query.matches ? 2 : 3);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return (
    <div className="folio-gallery">
      {pack(photos, columns).map((column, columnIndex) => (
        <div key={columnIndex} className="folio-column">
          {column.map((photo, index) => (
            <figure
              key={`${photo.src}-${index}`}
              className="folio-shot"
              style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
            >
              <Image
                src={photo.src}
                alt={photo.alt}
                fill
                sizes={columns === 2 ? "46vw" : "33vw"}
                style={{ objectFit: "cover", objectPosition: "center center" }}
              />
            </figure>
          ))}
        </div>
      ))}
    </div>
  );
}
