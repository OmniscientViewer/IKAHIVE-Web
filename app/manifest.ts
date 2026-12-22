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
    icons: [
      {
        src: "/ikahive-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/ikahive-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
