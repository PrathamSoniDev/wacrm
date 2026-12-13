import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.fullName,
    short_name: BRAND.name,
    description: `${BRAND.category} — ${BRAND.subtitle}. ${BRAND.tagline}.`,
    start_url: "/",
    display: "standalone",
    background_color: "#0F172A",
    theme_color: "#16A34A",
    icons: [
      {
        src: "/brand/watbot-icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/brand/watbot-icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
