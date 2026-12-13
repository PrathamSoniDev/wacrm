/**
 * Centralized brand and official company configuration for WatBot.
 *
 * Update these values in one place so the public homepage, authenticated
 * dashboard, email templates, metadata, and support widgets stay consistent.
 */

export const BRAND = {
  name: "WatBot",
  subtitle: "By Sell Tech IND. Productions",
  fullName: "WatBot – By Sell Tech IND. Productions",
  tagline: "Chat • Automate • Grow",
  logoPath: "/brand/watbot-logo.png",
  iconPath: "/brand/watbot-icon.png",
  category: "WhatsApp CRM & Business Automation Platform",
  companyName: "Sell Tech IND. Productions",
  website: "https://selltechindproductions.in/",
  appUrl: "https://watbot.selltechindproductions.in",
  appHost: "watbot.selltechindproductions.in",
  email: "info@selltechindproductions.in",
  emailHref: "mailto:info@selltechindproductions.in",
  phoneDisplay: "+91 8107734889",
  phoneHref: "tel:+918107734889",
  whatsappNumber: "918107734889",
  whatsappDefaultMessage:
    "Hello WatBot Support Team, I need assistance with the WatBot platform.",
  copyright:
    "© 2026 WatBot. Developed by Sell Tech IND. Productions. All Rights Reserved.",
} as const;

/**
 * Returns the canonical international WhatsApp support URL (`https://wa.me/918107734889?...`).
 */
export function getWhatsAppSupportUrl(
  message: string = BRAND.whatsappDefaultMessage,
): string {
  const digits = BRAND.whatsappNumber.replace(/\D/g, "");
  const trimmed = message.trim();
  if (!trimmed) {
    return `https://wa.me/${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(trimmed)}`;
}

/**
 * Resolves the canonical public URL of this deployment without a trailing slash.
 * Checks NEXT_PUBLIC_SITE_URL first, then NEXT_PUBLIC_APP_URL, falling back
 * to the official WatBot production application URL.
 */
export function getSiteUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return BRAND.appUrl.replace(/\/+$/, "");
}

/**
 * Resolves a canonical absolute URL for a route path. Ensures the homepage
 * canonical preserves a trailing slash (`https://watbot.selltechindproductions.in/`).
 */
export function getCanonicalUrl(path: string = "/"): string {
  const baseUrl = getSiteUrl();
  if (!path || path === "/") {
    return `${baseUrl}/`;
  }
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}
