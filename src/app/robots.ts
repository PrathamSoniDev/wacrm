import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/brand";

const DISALLOWED_PATHS = [
  "/dashboard",
  "/inbox",
  "/contacts",
  "/pipeline",
  "/broadcasts",
  "/automations",
  "/flows",
  "/ai",
  "/knowledge",
  "/settings",
  "/analytics",
  "/team",
  "/admin",
  "/login",
  "/signup",
  "/reset-password",
  "/forgot-password",
  "/invite",
  "/connect",
  "/api/",
];

const PUBLIC_ALLOW_PATHS = [
  "/",
  "/about",
  "/support",
  "/privacy",
  "/terms",
  "/llms.txt",
  "/llms-full.txt",
  "/opengraph-image",
];

const SEARCH_AND_AI_BOTS = [
  "*",
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "Claude-Web",
  "Applebot",
  "Google-Extended",
] as const;

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: SEARCH_AND_AI_BOTS.map((userAgent) => ({
      userAgent,
      allow: PUBLIC_ALLOW_PATHS,
      disallow: DISALLOWED_PATHS,
    })),
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
