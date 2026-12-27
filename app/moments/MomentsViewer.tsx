"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useBodyScrollLock } from "../scroll-lock";
import { ChevronIcon, CloseIcon, CopyIcon, ExternalIcon, SourceIcon, ZoomIcon } from "./MomentsIcons";
import { formatBytes, formatDate, t } from "./moments-i18n";
import { memberColor, memberName } from "./moments-members";
import {
  clampIndex,
  clampZoom,
  navigationForKey,
  preloadIndices,
  stepIndex,
  swipeDirection,
  zoomBy,
} from "./moments-slideshow";
import type { MomentsLocale, MomentsPost } from "./moments-types";

interface ViewerProps {
  post: MomentsPost;
  startIndex: number;
  locale: MomentsLocale;
  onClose: () => void;
}

export function MomentsViewer({ post, startIndex, locale, onClose }: ViewerProps) {
  const [index, setIndex] = useState(() => clampIndex(startIndex, post.media.length));
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pointerStart = useRef<number | null>(null);
  const image = post.media[index];
  const state = clampIndex(index, post.media.length);

  useBodyScrollLock(true);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    setFailed(false);
    setZoom(1);
    for (const target of preloadIndices(index, post.media.length)) {
      const asset = post.media[target]?.original;
      if (asset) {
        const preload = new Image();
        preload.src = asset.path;
      }
    }
  }, [index, post.media]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "+" || event.key === "=") {
        setZoom((value) => zoomBy(value, 1));
        return;
      }
      if (event.key === "-") {
        setZoom((value) => zoomBy(value, -1));
        return;
      }
      const next = navigationForKey(index, post.media.length, event.key);
      if (next !== null) {
        event.preventDefault();
        setIndex(next);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onClose, post.media.length]);

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(`${post.caption}\n${post.hashtags.join(" ")}`.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  function onPointerDown(event: ReactPointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointerStart.current = event.clientX;
  }

  function onPointerUp(event: ReactPointerEvent) {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (start == null) return;
    const direction = swipeDirection(event.clientX - start);
    if (direction) setIndex((value) => stepIndex(value, post.media.length, direction));
  }

  return (
    <div className="moments-viewer" role="dialog" aria-modal="true" aria-label={t(locale, "a11y.viewer")} data-post={post.id}>
      <div className="moments-viewer-top">
        <div className="moments-viewer-heading">
          <span className="moments-viewer-source" data-source={post.source}>
            <SourceIcon source={post.source} />
            {t(locale, `source.${post.source}`)}
          </span>
          <span className="moments-viewer-account">@{post.account}</span>
          <span className="moments-viewer-date">{formatDate(post.date, locale)}</span>
        </div>
        <div className="moments-viewer-actions">
          <span className="moments-viewer-counter" aria-live="polite">{state + 1} / {post.media.length}</span>
          <button type="button" className="moments-icon-btn" onClick={() => setZoom((value) => zoomBy(value, -1))} aria-label={t(locale, "viewer.zoomOut")} title={t(locale, "viewer.zoomOut")} disabled={zoom <= 1}>
            <ZoomIcon direction="out" />
          </button>
          <button type="button" className="moments-icon-btn" onClick={() => setZoom((value) => zoomBy(value, 1))} aria-label={t(locale, "viewer.zoom")} title={t(locale, "viewer.zoom")} disabled={zoom >= 3}>
            <ZoomIcon direction="in" />
          </button>
          <button ref={closeRef} type="button" className="moments-icon-btn moments-icon-btn--close" onClick={onClose} aria-label={t(locale, "viewer.close")} title={t(locale, "viewer.close")}>
            <CloseIcon />
          </button>
        </div>
      </div>

      <div
        className={`moments-viewer-stage${zoom > 1 ? " is-zoomed" : ""}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onDoubleClick={() => setZoom((value) => (value > 1 ? 1 : 2))}
      >
        {post.media.length > 1 ? (
          <button type="button" className="moments-viewer-arrow moments-viewer-arrow--prev" onClick={() => setIndex((value) => stepIndex(value, post.media.length, -1))} aria-label={t(locale, "viewer.prev")}>
            <ChevronIcon direction="left" />
          </button>
        ) : null}
        {failed ? (
          <p className="moments-viewer-fallback">{t(locale, "error.image")}</p>
        ) : (
          <img
            key={image.id}
            src={image.original.path}
            alt={image.alt}
            width={image.original.width}
            height={image.original.height}
            style={{ ["--zoom" as string]: String(zoom) }}
            onError={() => setFailed(true)}
            draggable={false}
          />
        )}
        {post.media.length > 1 ? (
          <button type="button" className="moments-viewer-arrow moments-viewer-arrow--next" onClick={() => setIndex((value) => stepIndex(value, post.media.length, 1))} aria-label={t(locale, "viewer.next")}>
            <ChevronIcon direction="right" />
          </button>
        ) : null}
      </div>

      {post.media.length > 1 ? (
        <div className="moments-viewer-strip" role="group" aria-label={t(locale, "viewer.thumbnails")}>
          {post.media.map((thumb, dot) => (
            <button
              key={thumb.id}
              type="button"
              className={`moments-viewer-thumb${dot === state ? " is-active" : ""}`}
              onClick={() => setIndex(dot)}
              aria-pressed={dot === state}
              aria-label={`${dot + 1} / ${post.media.length}`}
            >
              <img src={thumb.thumb?.path ?? thumb.original.path} alt="" width={72} height={90} loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}

      <div className="moments-viewer-info">
        <div className="moments-viewer-caption">
          <div className="moments-viewer-members">
            <span className="moments-viewer-group" data-group={post.group}>{post.group}</span>
            {post.members.map((member) => (
              <span key={member} className="moments-card-member" style={{ ["--member-color" as string]: memberColor(member) }}>
                {memberName(member, locale)}
              </span>
            ))}
          </div>
          <p>{post.caption}</p>
          {post.hashtags.length ? <p className="moments-viewer-hashtags">{post.hashtags.join(" ")}</p> : null}
        </div>
        <div className="moments-viewer-file">
          <span className="moments-quality" title={t(locale, "viewer.fit")}>
            <span className="moments-quality-dot" aria-hidden="true" />
            {t(locale, "viewer.original")}
          </span>
          <dl>
            <div><dt>{t(locale, "viewer.original")}</dt><dd>{image.original.width} × {image.original.height}</dd></div>
            <div><dt>File</dt><dd>{formatBytes(image.original.bytes, locale)}</dd></div>
            <div><dt>SHA-256</dt><dd className="moments-hash">{image.original.sha256.slice(0, 12)}</dd></div>
          </dl>
          <div className="moments-viewer-links">
            {post.post_url ? (
              <a href={post.post_url} target="_blank" rel="noreferrer noopener" className="moments-pill-link">
                {t(locale, "post.source")}
                <ExternalIcon />
              </a>
            ) : null}
            <a href={image.original.path} target="_blank" rel="noreferrer noopener" className="moments-pill-link">
              {t(locale, "viewer.download")}
              <ExternalIcon />
            </a>
            <button type="button" className="moments-pill-link" onClick={copyCaption}>
              <CopyIcon />
              {copied ? t(locale, "post.copied") : t(locale, "post.copy")}
            </button>
          </div>
          <p className="moments-viewer-hint">{t(locale, "viewer.keyboard")}</p>
          {post.preview ? <p className="moments-viewer-warning">{t(locale, "post.noLink")}</p> : null}
        </div>
      </div>
    </div>
  );
}
