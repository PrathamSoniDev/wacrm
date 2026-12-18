import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Globe, Mail, MessageCircle, Phone } from "lucide-react";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { buildRouteMetadata } from "@/config/seo.config";
import { buildSubpageSchemaGraph } from "@/lib/seo/schema";
import { MarketingNavbar } from "@/components/marketing/navbar";
import { MarketingFooter } from "@/components/marketing/footer";
import { MarketingMotionShell } from "@/components/marketing/marketing-motion-shell";
import { MarketingBreadcrumbs } from "@/components/marketing/breadcrumbs";
import { BrandLogo } from "@/components/brand/brand-logo";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = buildRouteMetadata("about");

export default function AboutPage() {
  const jsonLd = buildSubpageSchemaGraph({
    routeKey: "about",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "About WatBot", path: "/about" },
    ],
  });

  return (
    <MarketingMotionShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <MarketingNavbar />
      <main data-wb-section className="mx-auto w-full max-w-4xl flex-1 px-4 py-14 sm:px-6 lg:px-8">
        <MarketingBreadcrumbs
          items={[{ label: "Home", href: "/" }, { label: "About WatBot" }]}
        />
        <div data-wb-hero-badge className="mb-6">
          <BrandLogo size="lg" variant="full" />
        </div>
        <span
          data-wb-hero-badge
          className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
        >
          <Building2 className="size-3.5" />
          {BRAND.companyName}
        </span>

        <h1
          data-wb-hero-title
          className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl"
        >
          About {BRAND.fullName}
        </h1>
        <p
          data-wb-hero-sub
          className="mt-4 text-base leading-relaxed text-muted-foreground"
        >
          {BRAND.name} is a {BRAND.category} built and maintained by{" "}
          <strong className="text-foreground">{BRAND.companyName}</strong>. It
          helps growing businesses turn customer WhatsApp conversations into
          organized team workflows, trackable sales pipelines, and automated
          customer experiences.
        </p>

        <div data-wb-section className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="wb-glass-card wb-reveal rounded-xl border p-6">
            <h2 className="text-base font-semibold">Core Platform Modules</h2>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>• Shared WhatsApp Cloud API Team Inbox</li>
              <li>• Contact CRM, Tags, Custom Fields &amp; CSV Import</li>
              <li>• Multi-Pipeline Kanban Deal Management</li>
              <li>• Approved WhatsApp Template Broadcasts &amp; Analytics</li>
              <li>• Rule-Based Automations &amp; Visual Flow Builder</li>
              <li>• Bring-Your-Own-Key AI Drafts, Auto-Reply &amp; Knowledge Base</li>
              <li>• Automated Monthly Workspace Email Reports via Resend</li>
            </ul>
          </div>

          <div className="wb-glass-card wb-reveal rounded-xl border p-6">
            <h2 className="text-base font-semibold">Developer Information</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Company</dt>
                <dd className="font-medium text-foreground">
                  {BRAND.companyName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Regions Served</dt>
                <dd className="font-medium text-foreground">
                  India (HQ), Brazil, and global WhatsApp Business teams
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Website</dt>
                <dd>
                  <a
                    href={BRAND.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                  >
                    <Globe className="size-3.5" />
                    {BRAND.website}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Email</dt>
                <dd>
                  <a
                    href={BRAND.emailHref}
                    className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                  >
                    <Mail className="size-3.5" />
                    {BRAND.email}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  Mobile / WhatsApp
                </dt>
                <dd className="flex flex-wrap items-center gap-3">
                  <a
                    href={BRAND.phoneHref}
                    className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                  >
                    <Phone className="size-3.5" />
                    {BRAND.phoneDisplay}
                  </a>
                  <a
                    href={getWhatsAppSupportUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500 hover:underline"
                  >
                    <MessageCircle className="size-3.5" />
                    WhatsApp Chat
                  </a>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div data-wb-end className="wb-reveal mt-8 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className={cn(buttonVariants({ variant: "default", size: "lg" }))}
          >
            Get Started with WatBot
          </Link>
          <Link
            href="/support"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            Contact Support
          </Link>
        </div>
      </main>
      <MarketingFooter />
    </MarketingMotionShell>
  );
}
