import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { buildRouteMetadata } from "@/config/seo.config";
import { buildSubpageSchemaGraph } from "@/lib/seo/schema";
import { MarketingNavbar } from "@/components/marketing/navbar";
import { MarketingFooter } from "@/components/marketing/footer";
import { MarketingMotionShell } from "@/components/marketing/marketing-motion-shell";
import { MarketingBreadcrumbs } from "@/components/marketing/breadcrumbs";

export const metadata: Metadata = buildRouteMetadata("privacy");

export default function PrivacyPage() {
  const jsonLd = buildSubpageSchemaGraph({
    routeKey: "privacy",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Privacy Policy", path: "/privacy" },
    ],
  });

  return (
    <MarketingMotionShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <MarketingNavbar />
      <main data-wb-section className="mx-auto w-full max-w-3xl flex-1 px-4 py-14 sm:px-6 lg:px-8">
        <MarketingBreadcrumbs
          items={[{ label: "Home", href: "/" }, { label: "Privacy Policy" }]}
        />
        <h1 data-wb-hero-title className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
        <p data-wb-hero-sub className="mt-2 text-sm text-muted-foreground">
          {BRAND.fullName} · Effective 2026
        </p>

        <div
          data-wb-end
          className="wb-glass-card mt-8 space-y-6 rounded-xl border p-6 text-sm leading-relaxed text-muted-foreground sm:p-8"
        >
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              1. Information We Process
            </h2>
            <p>
              WatBot stores account registration details (name, email address,
              role, and workspace membership) and CRM workspace data that
              authorized workspace members enter or receive through their
              connected WhatsApp Business Cloud API integration.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              2. Credentials and Encryption
            </h2>
            <p>
              Sensitive business credentials such as WhatsApp Cloud API access
              tokens, webhook signing secrets, and customer-supplied AI provider
              keys are encrypted at rest using AES-256-GCM and are never exposed
              in plaintext client payloads.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              3. Multi-Tenant Isolation
            </h2>
            <p>
              Workspace data is isolated per account through server-side
              authorization checks and PostgreSQL Row-Level Security policies.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              4. Automated Email Reports
            </h2>
            <p>
              Monthly business summary emails are sent via Resend solely to the
              workspace owner or explicitly configured reporting recipient.
              Workspace administrators can update the recipient or disable
              monthly reports at any time under Settings → Monthly reports.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              5. Contact
            </h2>
            <p>
              For privacy questions, contact {BRAND.companyName} at{" "}
              <a
                href={BRAND.emailHref}
                className="font-medium text-primary hover:underline"
              >
                {BRAND.email}
              </a>{" "}
              or{" "}
              <a
                href={BRAND.phoneHref}
                className="font-medium text-primary hover:underline"
              >
                {BRAND.phoneDisplay}
              </a>
              .
            </p>
          </section>
        </div>
      </main>
      <MarketingFooter />
    </MarketingMotionShell>
  );
}
