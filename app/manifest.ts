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
        src: "/logo.png",
        sizes: "1344x756",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
