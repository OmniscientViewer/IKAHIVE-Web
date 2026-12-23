import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "IKAHIVE",
    short_name: "IKAHIVE",
    description: "IVE · KiiiKiii Archiving",
    start_url: "/",
    display: "standalone",
    background_color: "#11131F",
    theme_color: "#11131F",
    icons: [192, 512].map(size => ({
      src: "/brand-icon?size=" + size + "&v=2",
      sizes: size + "x" + size,
      type: "image/png",
      purpose: "any",
    })),
  };
}
