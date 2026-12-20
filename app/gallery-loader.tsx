"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { Gallery } from "./gallery";

const GalleryView = dynamic(() => import("./gallery").then((mod) => mod.Gallery), {
  loading: () => <div className="min-h-[100dvh] bg-[#11131F]" />,
});

export function GalleryLoader(props: ComponentProps<typeof Gallery>) {
  return <GalleryView {...props} />;
}
