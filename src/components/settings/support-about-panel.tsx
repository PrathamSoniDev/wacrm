"use client";

import Link from "next/link";
import { ExternalLink, Globe, Mail, MessageCircle, Phone } from "lucide-react";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingsPanelHead } from "./settings-panel-head";

export function SupportAboutPanel() {
  return (
    <section className="max-w-3xl space-y-6 animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="Support & About WatBot"
        description={`Official customer support and developer information for ${BRAND.fullName}.`}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <BrandLogo size="md" variant="full" />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            <strong className="text-foreground">{BRAND.name}</strong> is a{" "}
            {BRAND.category} built by{" "}
            <strong className="text-foreground">{BRAND.companyName}</strong>.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <a
              href={BRAND.website}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3.5 transition-colors hover:border-primary/40"
            >
              <Globe className="size-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Website</div>
                <div className="truncate font-medium text-foreground">
                  selltechindproductions.in
                </div>
              </div>
            </a>

            <a
              href={BRAND.emailHref}
              className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3.5 transition-colors hover:border-primary/40"
            >
              <Mail className="size-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Support Email</div>
                <div className="truncate font-medium text-foreground">
                  {BRAND.email}
                </div>
              </div>
            </a>

            <a
              href={BRAND.phoneHref}
              className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-3.5 transition-colors hover:border-primary/40"
            >
              <Phone className="size-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Phone</div>
                <div className="font-medium text-foreground">
                  {BRAND.phoneDisplay}
                </div>
              </div>
            </a>

            <a
              href={getWhatsAppSupportUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5 transition-colors hover:border-emerald-500/60"
            >
              <MessageCircle className="size-4 shrink-0 text-emerald-500" />
              <div className="min-w-0">
                <div className="text-xs text-emerald-600 dark:text-emerald-400">
                  WhatsApp Support
                </div>
                <div className="font-medium text-foreground">
                  Chat with WatBot Support
                </div>
              </div>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4 text-xs">
            <Link
              href="/support"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Customer Support Page <ExternalLink className="size-3" />
            </Link>
            <Link href="/about" className="hover:text-foreground hover:underline">
              About WatBot
            </Link>
            <Link href="/privacy" className="hover:text-foreground hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-foreground hover:underline">
              Terms of Service
            </Link>
          </div>

          <p className="text-xs text-muted-foreground/80">{BRAND.copyright}</p>
        </CardContent>
      </Card>
    </section>
  );
}
