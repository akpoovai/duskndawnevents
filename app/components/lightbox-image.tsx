"use client";

import Image from "next/image";
import { useState } from "react";

const LIGHTBOX_SIZES = "(max-width: 767px) calc(100vw - 36px), calc(100vw - 176px)";

export function LightboxImage({
  src,
  alt,
  width,
  height,
  onClick,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  onClick?: (event: React.MouseEvent<HTMLImageElement>) => void;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      // Fallback keeps the photograph visible if the resized image cannot be generated or loaded.
      // eslint-disable-next-line @next/next/no-img-element
      <img key={`${src}-original`} src={src} alt={alt} onClick={onClick} />
    );
  }

  return (
    <Image
      key={src}
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={LIGHTBOX_SIZES}
      loading="eager"
      decoding="async"
      onClick={onClick}
      onError={() => setFailed(true)}
      style={{ width: "auto", height: "auto", maxWidth: "100%", maxHeight: "100%" }}
    />
  );
}
