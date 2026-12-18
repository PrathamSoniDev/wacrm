import type { MetadataRoute } from "next";
import { getCanonicalUrl } from "@/lib/brand";
import { ROUTES_SEO, type PublicRouteKey } from "@/config/seo.config";

const ORDERED_ROUTE_KEYS: PublicRouteKey[] = [
  "home",
  "about",
  "support",
  "privacy",
  "terms",
];

export default function sitemap(): MetadataRoute.Sitemap {
  return ORDERED_ROUTE_KEYS.map((key) => {
    const route = ROUTES_SEO[key];
    return {
      url: getCanonicalUrl(route.path),
      lastModified: new Date(route.lastModified),
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    };
  });
}
