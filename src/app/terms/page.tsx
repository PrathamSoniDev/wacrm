import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { buildRouteMetadata } from "@/config/seo.config";
import { buildSubpageSchemaGraph } from "@/lib/seo/schema";
import { MarketingNavbar } from "@/components/marketing/navbar";
import { MarketingFooter } from "@/components/marketing/footer";
import { MarketingMotionShell } from "@/components/marketing/marketing-motion-shell";
import { MarketingBreadcrumbs } from "@/components/marketing/breadcrumbs";

export const metadata: Metadata = buildRouteMetadata("terms");

export default function TermsPage() {
  const jsonLd = buildSubpageSchemaGraph({
    routeKey: "terms",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Terms of Service", path: "/terms" },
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
          items={[{ label: "Home", href: "/" }, { label: "Terms of Service" }]}
        />
        <h1 data-wb-hero-title className="text-3xl font-bold tracking-tight">Terms of Service</h1>
        <p data-wb-hero-sub className="mt-2 text-sm text-muted-foreground">
          {BRAND.fullName} · Effective 2026
        </p>

        <div
          data-wb-end
          className="wb-glass-card mt-8 space-y-6 rounded-xl border p-6 text-sm leading-relaxed text-muted-foreground sm:p-8"
        >
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              1. Platform Use
            </h2>
            <p>
              WatBot is provided by {BRAND.companyName} to help businesses
              manage WhatsApp Business Cloud API communications, contacts,
              deals, broadcasts, and workflow automations.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              2. WhatsApp &amp; Meta Compliance
            </h2>
            <p>
              Workspace administrators are responsible for maintaining an
              authorized Meta WhatsApp Business Account, securing customer
              opt-in consent for broadcast messages, and adhering to Meta&apos;s
              WhatsApp Business and Commerce Policies.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              3. Account Security &amp; Administration
            </h2>
            <p>
              You are responsible for safeguarding your login credentials, API
              keys, and third-party AI provider keys configured within your
              workspace. Platform administrators may suspend accounts that
              violate abuse or security safeguards while preserving data for
              review.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">
              4. Support Contact
            </h2>
            <p>
              Questions regarding these terms may be sent to {BRAND.companyName}{" "}
              at{" "}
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
