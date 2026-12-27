"use client";

import { useState } from "react";
import { SourceIcon, ExternalIcon, CopyIcon } from "./MomentsIcons";
import { formatDate, t } from "./moments-i18n";
import { memberColor, memberName } from "./moments-members";
import type { MomentsLocale, MomentsPost } from "./moments-types";

interface PostCardProps {
  post: MomentsPost;
  locale: MomentsLocale;
  onOpen: (post: MomentsPost, index: number) => void;
  index: number;
}

export function MomentsPostCard({ post, locale, onOpen, index }: PostCardProps) {
  const [slide, setSlide] = useState(0);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const images = post.media;
  const current = images[Math.min(slide, images.length - 1)];
  const preview = current.thumb?.path ?? current.original.path;

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(`${post.caption}\n${post.hashtags.join(" ")}`.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article className="moments-card" data-post={post.id} data-group={post.group} style={{ ["--delay" as string]: `${Math.min(index, 12) * 28}ms` }}>
      <div className="moments-card-media" data-count={images.length}>
        <button
          type="button"
          className="moments-card-open"
          onClick={() => onOpen(post, slide)}
          aria-label={`${post.media[slide]?.alt ?? post.caption} — ${t(locale, "post.open")}`}
        >
          {failed ? (
            <span className="moments-card-fallback">{t(locale, "error.image")}</span>
          ) : (
            <img
              key={current.id}
              src={preview}
              alt={current.alt}
              width={current.thumb?.width ?? current.original.width}
              height={current.thumb?.height ?? current.original.height}
              loading="lazy"
              decoding="async"
              onError={() => setFailed(true)}
            />
          )}
          <span className="moments-card-shade" aria-hidden="true" />
          <span className="moments-card-source" style={{ ["--source-accent" as string]: sourceAccent(post) }} title={t(locale, `source.${post.source}`)}>
            <SourceIcon source={post.source} />
            <span>{t(locale, `source.${post.source}`)}</span>
          </span>
          {images.length > 1 ? (
            <span className="moments-card-count" aria-label={`${images.length} ${t(locale, "post.photos")}`}>
              {slide + 1}/{images.length}
            </span>
          ) : null}
          {post.preview ? <span className="moments-card-preview">{t(locale, "badge.preview")}</span> : null}
        </button>
        {images.length > 1 ? (
          <div className="moments-card-dots" role="group" aria-label={t(locale, "viewer.thumbnails")}>
            {images.map((image, dot) => (
              <button
                key={image.id}
                type="button"
                className={`moments-card-dot${dot === slide ? " is-active" : ""}`}
                aria-label={`${dot + 1} / ${images.length}`}
                aria-pressed={dot === slide}
                onClick={() => setSlide(dot)}
              />
            ))}
          </div>
        ) : null}
      </div>

      <div className="moments-card-body">
        <div className="moments-card-topline">
          <span className="moments-card-account">@{post.account}</span>
          <time dateTime={post.posted_at}>{formatDate(post.date, locale)}</time>
        </div>
        <div className="moments-card-members">
          <span className="moments-card-group" data-group={post.group}>{post.group}</span>
          {post.members.map((member) => (
            <span key={member} className="moments-card-member" style={{ ["--member-color" as string]: memberColor(member) }}>
              {memberName(member, locale)}
            </span>
          ))}
        </div>
        <p className="moments-card-caption">{post.caption}</p>
        <div className="moments-card-footer">
          {post.post_url ? (
            <a className="moments-card-link" href={post.post_url} target="_blank" rel="noreferrer noopener">
              {t(locale, "post.source")}
              <ExternalIcon />
            </a>
          ) : (
            <span className="moments-card-nolink" title={t(locale, "post.noLink")}>
              {t(locale, "post.noLink")}
            </span>
          )}
          <div className="moments-card-tools">
            {post.hashtags.length ? <span className="moments-card-tags">{post.hashtags.slice(0, 2).join(" ")}</span> : null}
            <button type="button" className="moments-icon-btn" onClick={copyCaption} aria-label={t(locale, "post.copy")} title={t(locale, "post.copy")}>
              {copied ? <span className="moments-copied">{t(locale, "post.copied")}</span> : <CopyIcon />}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function sourceAccent(post: MomentsPost): string {
  if (post.source === "instagram") return "#E1306C";
  if (post.source === "x") return "#E7E9EA";
  return "#FF4D6D";
}
