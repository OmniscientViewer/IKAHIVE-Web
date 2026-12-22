"use client";

import dynamic from "next/dynamic";
import { useMemo, type ComponentProps } from "react";
import { unpackArchiveContents, type ContentsTransport } from "./archive-transport";
import type { Gallery } from "./gallery";

const GalleryView = dynamic(() => import("./gallery").then((mod) => mod.Gallery), {
  loading: () => <div className="min-h-[100dvh] bg-[#11131F]" />,
});

type GalleryLoaderProps = Omit<ComponentProps<typeof Gallery>, "contents"> & {
  contentsTransport: ContentsTransport;
};

export function GalleryLoader({ contentsTransport, ...props }: GalleryLoaderProps) {
  const contents = useMemo(() => unpackArchiveContents(contentsTransport), [contentsTransport]);
  return <GalleryView {...props} contents={contents} />;
}
