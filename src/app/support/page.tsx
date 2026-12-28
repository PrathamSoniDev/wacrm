import type { Metadata } from "next";
import Link from "next/link";
import {
  CheckCircle2,
  Globe,
  Headphones,
  Mail,
  MessageCircle,
  PlugZap,
} from "lucide-react";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { buildRouteMetadata } from "@/config/seo.config";
import { buildSubpageSchemaGraph } from "@/lib/seo/schema";
import { MarketingNavbar } from "@/components/marketing/navbar";
import { MarketingFooter } from "@/components/marketing/footer";
import { MarketingMotionShell } from "@/components/marketing/marketing-motion-shell";
import { MarketingBreadcrumbs } from "@/components/marketing/breadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = buildRouteMetadata("support");

export default function SupportPage() {
  const jsonLd = buildSubpageSchemaGraph({
    routeKey: "support",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Customer Support", path: "/support" },
    ],
  });

  return (
    <MarketingMotionShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <MarketingNavbar />
      <main data-wb-section className="mx-auto w-full max-w-5xl flex-1 px-4 py-14 sm:px-6 lg:px-8">
        <MarketingBreadcrumbs
          items={[{ label: "Home", href: "/" }, { label: "Customer Support" }]}
        />
        <div className="max-w-2xl">
          <span
            data-wb-hero-badge
            className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
          >
            <Headphones className="size-3.5" />
            Official Customer Support
          </span>
          <h1
            data-wb-hero-title
            className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl"
          >
            How can WatBot Support help you?
          </h1>
          <p
            data-wb-hero-sub
            className="mt-3 text-base text-muted-foreground"
          >
            {BRAND.name} is developed and supported by {BRAND.companyName}. Reach
            our team directly for workspace onboarding, WhatsApp Business setup,
            or account assistance.
          </p>
        </div>

        <div data-wb-section className="mt-10 grid gap-5 sm:grid-cols-2">
          <div className="wb-glass-card wb-reveal rounded-xl border border-emerald-500/30 p-6">
            <MessageCircle className="size-6 text-emerald-500" />
            <h2 className="mt-4 text-lg font-semibold">WhatsApp Support</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Chat directly with the WatBot Support Team on WhatsApp at{" "}
              <span className="font-medium text-foreground">
                {BRAND.phoneDisplay}
              </span>
              .
            </p>
            <a
              href={getWhatsAppSupportUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "mt-5 gap-2 bg-[#25D366] text-white hover:bg-[#1EBE5D]",
              )}
            >
              <MessageCircle className="size-4" />
              Chat on WhatsApp
            </a>
          </div>

          <div className="wb-glass-card wb-reveal rounded-xl border p-6">
            <Mail className="size-6 text-primary" />
            <h2 className="mt-4 text-lg font-semibold">Email &amp; Phone</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Prefer email or a direct phone call? Contact our support desk:
            </p>
            <div className="mt-4 space-y-2.5 text-sm">
              <div>
                <span className="text-muted-foreground">Email: </span>
                <a
                  href={BRAND.emailHref}
                  className="font-medium text-primary hover:underline"
                >
                  {BRAND.email}
                </a>
              </div>
              <div>
                <span className="text-muted-foreground">Phone: </span>
                <a
                  href={BRAND.phoneHref}
                  className="font-medium text-primary hover:underline"
                >
                  {BRAND.phoneDisplay}
                </a>
              </div>
              <div>
                <span className="text-muted-foreground">Website: </span>
                <a
                  href={BRAND.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  <Globe className="size-3.5" />
                  {BRAND.website}
                </a>
              </div>
            </div>
          </div>
        </div>

        <section
          data-wb-section
          data-wb-end
          className="wb-glass-card wb-reveal mt-12 rounded-xl border p-6 sm:p-8"
        >
          <div className="flex items-center gap-2 text-base font-semibold">
            <PlugZap className="size-5 text-primary" />
            Quick Setup Checklist
          </div>
          <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
            {[
              "Activate your workspace with either the WatBot Starter Plan (₹499/month) or Pro Plan (₹899/month) via Razorpay after your 7-day free trial.",
              "Connect your WhatsApp Business credentials in Settings → WhatsApp, or message our team on WhatsApp for guided onboarding.",
              "Invite teammates from Settings → Team members using one-time role-scoped links.",
              "Configure monthly business report recipients and timezone in Settings → Monthly reports.",
            ].map((step) => (
              <li key={step} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/settings?tab=whatsapp"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              Open WhatsApp Settings
            </Link>
            <Link
              href="/about"
              className={cn(buttonVariants({ variant: "ghost" }))}
            >
              About {BRAND.name}
            </Link>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </MarketingMotionShell>
  );
}
