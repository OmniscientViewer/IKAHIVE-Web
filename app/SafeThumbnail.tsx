"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const FALLBACK_IMAGE = "/logo.png";
const THUMB_QUALITIES = ["maxresdefault", "sddefault", "hqdefault"] as const;

type ThumbQuality = (typeof THUMB_QUALITIES)[number];

function youtubeThumbnail(videoId: string, quality: ThumbQuality): string {
  return `https://i.ytimg.com/vi/${videoId}/${quality}.jpg`;
}

function youtubeIdFromThumb(url: string): string | null {
  const match = url.match(/\/vi\/([^/]+)\//);
  return match?.[1] ?? null;
}

function qualityFromSrc(src: string): ThumbQuality | null {
  if (src.includes("maxresdefault.jpg")) return "maxresdefault";
  if (src.includes("sddefault.jpg")) return "sddefault";
  if (src.includes("hqdefault.jpg")) return "hqdefault";
  return null;
}

function nextThumbSrc(src: string, videoId: string | null): string {
  const quality = qualityFromSrc(src);
  if (videoId && quality === "maxresdefault") return youtubeThumbnail(videoId, "sddefault");
  if (videoId && quality === "sddefault") return youtubeThumbnail(videoId, "hqdefault");
  if (videoId && quality !== "hqdefault") return youtubeThumbnail(videoId, "hqdefault");
  return FALLBACK_IMAGE;
}

function initialThumbSrc(videoId: string | null, src: string | null | undefined): string {
  if (videoId) return youtubeThumbnail(videoId, "maxresdefault");
  if (src && src.trim()) return src;
  return FALLBACK_IMAGE;
}

export function SafeThumbnail({
  videoId,
  src,
  className,
  loading,
  alt = "",
}: {
  videoId?: string | null;
  src?: string | null;
  className: string;
  loading?: "lazy" | "eager";
  alt?: string;
}) {
  const resolvedId = videoId || (src ? youtubeIdFromThumb(src) : null);
  const [current, setCurrent] = useState(() => initialThumbSrc(resolvedId, src));
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setCurrent(initialThumbSrc(resolvedId, src));
  }, [resolvedId, src]);

  const advance = (from?: string) => {
    setCurrent((prev) => {
      const active = from || prev;
      if (active === FALLBACK_IMAGE) return active;
      const next = nextThumbSrc(active, resolvedId);
      return next === active ? FALLBACK_IMAGE : next;
    });
  };

  const handleDummy = (img: HTMLImageElement) => {
    if (img.naturalWidth <= 0 || img.naturalWidth > 120) return;
    if ((img.currentSrc || img.src).includes(FALLBACK_IMAGE)) return;
    advance(img.currentSrc || img.src);
  };

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img?.complete) handleDummy(img);
  }, [current, resolvedId]);

  return (
    <img
      ref={imgRef}
      src={current}
      alt={alt}
      loading={loading ?? "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      className={className}
      onError={() => advance()}
      onLoad={(event) => handleDummy(event.currentTarget)}
    />
  );
}
