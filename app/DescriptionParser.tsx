"use client";

import { Fragment, type MouseEvent, type ReactNode } from "react";

const TOKEN_RE =
  /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)|(?<![A-Za-z0-9._%+-])(@[A-Za-z0-9._-]+)|(?<!\d)((?:\d{1,2}:)?\d{1,2}:\d{2})(?!\d)/g;

function timestampToSeconds(value: string) {
  const parts = value.split(":").map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function trimUrl(url: string) {
  return url.replace(/[),.;!?]+$/g, "");
}

function urlHref(url: string) {
  return url.startsWith("www.") ? `https://${url}` : url;
}

function stopDescriptionEvent(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

export function DescriptionParser({
  text,
  onSeek,
  className,
}: {
  text: string;
  onSeek?: (time: number) => void;
  className?: string;
}) {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const source = text ?? "";
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(source))) {
    if (match.index > lastIndex) nodes.push(source.slice(lastIndex, match.index));
    const [raw, url, handle, stamp] = match;
    if (url) {
      const href = trimUrl(url);
      nodes.push(
        <a
          key={`url-${match.index}`}
          href={urlHref(href)}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-sky-400 hover:underline"
          onClick={stopDescriptionEvent}
          onPointerDown={stopDescriptionEvent}
          onMouseDown={stopDescriptionEvent}
        >
          {href}
        </a>,
      );
      if (href.length < url.length) nodes.push(url.slice(href.length));
    } else if (handle) {
      nodes.push(
        <a
          key={`handle-${match.index}`}
          href={`https://www.youtube.com/${handle}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-400 hover:underline"
          onClick={stopDescriptionEvent}
          onPointerDown={stopDescriptionEvent}
          onMouseDown={stopDescriptionEvent}
        >
          {handle}
        </a>,
      );
    } else if (stamp) {
      const seconds = timestampToSeconds(stamp);
      if (seconds == null || !onSeek) {
        nodes.push(stamp);
      } else {
        nodes.push(
          <button
            key={`stamp-${match.index}`}
            type="button"
            className="font-semibold text-sky-400 hover:underline"
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              event.stopPropagation();
              onSeek(seconds);
            }}
            onPointerDown={stopDescriptionEvent}
            onMouseDown={stopDescriptionEvent}
          >
            {stamp}
          </button>,
        );
      }
    } else {
      nodes.push(raw);
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < source.length) nodes.push(source.slice(lastIndex));

  return (
    <span className={className}>
      {nodes.map((node, index) => (
        <Fragment key={index}>{node}</Fragment>
      ))}
    </span>
  );
}
