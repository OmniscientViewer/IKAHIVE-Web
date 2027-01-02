"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { unpackArchiveContents, type ContentsTransport } from "./archive-transport";
import type { ContentVideo } from "./archive-types";
import type { FeedVersion } from "./live-content";
import { useLiveContent } from "./use-live-content";
import type { Gallery } from "./gallery";

const GalleryView = dynamic(() => import("./gallery").then((mod) => mod.Gallery), {
  loading: () => <div className="min-h-[100dvh] bg-[#11131F]" />,
});

type GalleryLoaderProps = Omit<ComponentProps<typeof Gallery>, "contents"> & {
  contentsSeed: ContentVideo[];
  contentsFeed: { url: string; version: string };
  bundledVersion?: FeedVersion;
};

export function GalleryLoader({ contentsSeed, contentsFeed, bundledVersion, ...props }: GalleryLoaderProps) {
  const initial = useMemo(
    () => ({ videos: props.videos, youtubeLives: props.youtubeLives, contents: contentsSeed, shortsOriginals: props.shortsOriginals }),
    [props.videos, props.youtubeLives, contentsSeed, props.shortsOriginals],
  );
  const { data, replaceContents } = useLiveContent(initial, bundledVersion);
  const [fullArchive, setFullArchive] = useState(false);

  useEffect(() => {
    if (!contentsFeed.url) return;
    let stopped = false;
    const controller = new AbortController();
    void (async () => {
      const url = contentsFeed.version ? `${contentsFeed.url}?v=${contentsFeed.version}` : contentsFeed.url;
      const response = await fetch(url, {
        cache: "force-cache",
        credentials: "omit",
        signal: controller.signal,
      });
      if (!response.ok) return;
      const rows = unpackArchiveContents((await response.json()) as ContentsTransport);
      if (stopped || !rows.length) return;
      replaceContents(rows);
      setFullArchive(true);
    })().catch(() => {});
    return () => {
      stopped = true;
      controller.abort();
    };
  }, [contentsFeed.url, contentsFeed.version, replaceContents]);

  const latest = useMemo(
    () =>
      [...data.videos, ...data.contents, ...data.youtubeLives].reduce<string | null>(
        (date, row) => (row.date && (!date || row.date > date) ? row.date : date),
        props.lastUpdated,
      ),
    [data, props.lastUpdated],
  );
  const loadedCount = data.videos.length + data.contents.length + data.youtubeLives.length + props.notices.length;
  return (
    <GalleryView
      {...props}
      {...data}
      lastUpdated={latest}
      archiveCount={fullArchive ? loadedCount : props.archiveCount}
    />
  );
}
