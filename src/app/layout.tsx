import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { ThemeProvider } from "@/hooks/use-theme";
import { ThemedToaster } from "@/components/themed-toaster";
import { FloatingWhatsAppButton } from "@/components/support/floating-whatsapp-button";
import { BRAND, getCanonicalUrl, getSiteUrl } from "@/lib/brand";
import {
  GOOGLE_SITE_VERIFICATION,
  SEO_PRIMARY_TOPICS,
} from "@/config/seo.config";
import {
  DEFAULT_META_APP_ID,
  META_JS_SDK_VERSION,
} from "@/lib/whatsapp/embedded-signup-config";
import {
  DEFAULT_MODE,
  DEFAULT_THEME,
  MODE_STORAGE_KEY,
  MODES,
  STORAGE_KEY,
  THEME_IDS,
} from "@/lib/themes";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  const siteUrl = getSiteUrl();
  const description = t("description");
  const ogImageUrl = `${siteUrl}/opengraph-image`;
  const canonicalRoot = getCanonicalUrl("/");
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: `${BRAND.name} – WhatsApp CRM & Business Automation | ${BRAND.companyName}`,
      template: `%s | ${BRAND.name}`,
    },
    description,
    keywords: [...SEO_PRIMARY_TOPICS],
    applicationName: BRAND.name,
    authors: [{ name: BRAND.companyName, url: BRAND.website }],
    creator: BRAND.companyName,
    publisher: BRAND.companyName,
    alternates: {
      canonical: "/",
      languages: {
        en: canonicalRoot,
        "x-default": canonicalRoot,
      },
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      url: canonicalRoot,
      siteName: BRAND.fullName,
      title: `${BRAND.name} – WhatsApp CRM & Business Automation | ${BRAND.companyName}`,
      description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: `${BRAND.fullName} — ${BRAND.tagline}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${BRAND.name} – WhatsApp CRM & Business Automation`,
      description,
      images: [ogImageUrl],
    },
    verification: {
      google: GOOGLE_SITE_VERIFICATION,
    },
    formatDetection: {
      email: false,
      address: false,
      telephone: false,
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#020617",
  colorScheme: "dark light",
};

// Inline boot script — runs before React hydrates so the user's
// chosen accent (data-theme) AND mode (data-mode) are on the <html>
// element before first paint. Without this every page load flashes
// the server-rendered defaults for a frame before the React tree
// mounts and applies the picked values.
//
// Kept dependency-free (no imports, no JSX) — must be a string the
// browser can run as a single <script>. Knowledge of valid ids is
// sourced from the THEME_IDS / MODES constants so adding one doesn't
// silently break the boot path.
const THEME_BOOT_SCRIPT = `
(function(){
  var d = document.documentElement;
  try {
    var THEME_KEY = ${JSON.stringify(STORAGE_KEY)};
    var THEME_DEFAULT = ${JSON.stringify(DEFAULT_THEME)};
    var THEMES = ${JSON.stringify(THEME_IDS)};
    var savedTheme = localStorage.getItem(THEME_KEY);
    d.dataset.theme = THEMES.indexOf(savedTheme) !== -1 ? savedTheme : THEME_DEFAULT;

    var MODE_KEY = ${JSON.stringify(MODE_STORAGE_KEY)};
    var MODE_DEFAULT = ${JSON.stringify(DEFAULT_MODE)};
    var MODES = ${JSON.stringify(MODES)};
    var savedMode = localStorage.getItem(MODE_KEY);
    d.dataset.mode = MODES.indexOf(savedMode) !== -1 ? savedMode : MODE_DEFAULT;
  } catch (_e) {
    d.dataset.theme = ${JSON.stringify(DEFAULT_THEME)};
    d.dataset.mode = ${JSON.stringify(DEFAULT_MODE)};
  }
})();
`;

const META_APP_ID_FOR_SDK =
  process.env.NEXT_PUBLIC_META_APP_ID?.trim() || DEFAULT_META_APP_ID;

const META_FB_SDK_INIT_SCRIPT = `
window.fbAsyncInit = function() {
  if (typeof FB !== "undefined") {
    FB.init({
      appId: ${JSON.stringify(META_APP_ID_FOR_SDK)},
      autoLogAppEvents: true,
      xfbml: true,
      version: ${JSON.stringify(META_JS_SDK_VERSION)}
    });
  }
};
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html
      lang={locale}
      data-theme={DEFAULT_THEME}
      data-mode={DEFAULT_MODE}
      className={`${inter.variable} h-full antialiased`}
      // The `theme-boot` script below rewrites `data-theme` and
      // `data-mode` on <html> from localStorage before React hydrates,
      // so for any non-default choice the client DOM intentionally
      // differs from the server-rendered defaults. suppressHydration-
      // Warning silences the expected mismatch — it only applies to
      // this element's own attributes, so genuine mismatches in
      // children still surface.
      suppressHydrationWarning
    >
      <head>
        <link
          rel="alternate"
          type="text/plain"
          title="LLMs.txt"
          href="/llms.txt"
        />
        <Script
          id="theme-boot"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }}
        />
      </head>
      <body className="min-h-full bg-background text-foreground font-sans">
        <Script
          id="meta-fb-async-init"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{ __html: META_FB_SDK_INIT_SCRIPT }}
        />
        <Script
          id="facebook-jssdk"
          src="https://connect.facebook.net/en_US/sdk.js"
          strategy="afterInteractive"
          async
          defer
          crossOrigin="anonymous"
        />
        <NextIntlClientProvider messages={messages} locale={locale}>
          <ThemeProvider>
            {children}
            <FloatingWhatsAppButton />
            <ThemedToaster />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
