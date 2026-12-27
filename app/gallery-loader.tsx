"use client";

import dynamic from "next/dynamic";
import { useMemo, type ComponentProps } from "react";
import { unpackArchiveContents, type ContentsTransport } from "./archive-transport";
import type { FeedVersion } from "./live-content";
import { useLiveContent } from "./use-live-content";
import type { Gallery } from "./gallery";

const GalleryView = dynamic(() => import("./gallery").then((mod) => mod.Gallery), {
  loading: () => <div className="min-h-[100dvh] bg-[#11131F]" />,
});

type GalleryLoaderProps = Omit<ComponentProps<typeof Gallery>, "contents"> & {
  contentsTransport: ContentsTransport;
  bundledVersion?: FeedVersion;
};

export function GalleryLoader({ contentsTransport, bundledVersion, ...props }: GalleryLoaderProps) {
  const contents = useMemo(() => unpackArchiveContents(contentsTransport), [contentsTransport]);
  const data = useLiveContent(useMemo(() => ({ videos: props.videos, youtubeLives: props.youtubeLives, contents, shortsOriginals: props.shortsOriginals }), [props.videos, props.youtubeLives, contents, props.shortsOriginals]), bundledVersion);
  const latest = useMemo(() => [...data.videos, ...data.contents, ...data.youtubeLives].reduce<string | null>((date, row) => row.date && (!date || row.date > date) ? row.date : date, props.lastUpdated), [data, props.lastUpdated]);
  return <GalleryView {...props} {...data} lastUpdated={latest} archiveCount={data.videos.length + data.contents.length + data.youtubeLives.length + props.notices.length} />;
}
