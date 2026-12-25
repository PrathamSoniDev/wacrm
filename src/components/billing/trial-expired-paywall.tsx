"use client";

import { CheckCircle2, Lock, LogOut, MessageCircle, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import { RazorpayRenewalButton } from "@/components/billing/razorpay-renewal-button";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { getWhatsAppSupportUrl } from "@/lib/brand";

export function TrialExpiredPaywall() {
  const { subscriptionAccess, refreshProfile, signOut, account, profile } =
    useAuth();
  const t = useTranslations("Trial");
  const features = (t.raw("planFeatures") as string[]) ?? [];
  const isTrialExpired = subscriptionAccess.status === "trial_expired";

  return (
    <div className="flex min-h-dvh-safe flex-col bg-gradient-to-br from-[#030806] via-[#051a12] to-[#002d1f] px-4 py-6 text-foreground">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
        <BrandLogo size="md" variant="full" />
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={signOut}
            className="gap-1.5 text-emerald-100 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="size-4" />
            {t("signOutButton")}
          </Button>
        </div>
      </header>

      <main className="mx-auto my-auto flex w-full max-w-xl flex-col items-center py-10">
        <div className="w-full rounded-2xl border border-emerald-500/25 bg-card/95 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/15 text-amber-500">
              <Lock className="size-6" aria-hidden="true" />
            </div>

            <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
              {t("expiredBadge")}
            </span>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {isTrialExpired
                ? t("expiredTitle")
                : t("expiredSubExpiredTitle")}
            </h1>

            <p className="mt-2.5 max-w-md text-sm leading-relaxed text-muted-foreground">
              {t("expiredDesc")}
            </p>

            {account?.name || profile?.email ? (
              <p className="mt-2 text-xs font-medium text-muted-foreground">
                {account?.name ? `${account.name} · ` : ""}
                {profile?.email ?? ""}
              </p>
            ) : null}
          </div>

          <div className="mt-6 rounded-xl border border-primary/25 bg-primary/5 p-5">
            <div className="flex items-baseline justify-between gap-4 border-b border-border/80 pb-4">
              <div>
                <p className="text-sm font-bold text-foreground">
                  {t("planName")}
                </p>
                <p className="text-xs text-muted-foreground">
                  Full CRM, AI &amp; Website Widget
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-foreground">
                  {t("planPrice")}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t("planPeriod")}
                </p>
              </div>
            </div>

            <ul className="mt-4 space-y-2.5 text-sm">
              {features.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span className="text-foreground">{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex flex-col gap-3">
            <RazorpayRenewalButton
              size="lg"
              label={t("renewButton")}
              className="h-12 w-full text-sm"
              onSuccess={refreshProfile}
            />

            <a
              href={getWhatsAppSupportUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-border bg-background text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              <MessageCircle className="size-4 text-emerald-500" />
              {t("supportLink")}
            </a>
          </div>

          <div className="mt-5 flex items-center justify-center gap-2 text-center text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0 text-emerald-500" />
            <span>{t("dataSafeNote")}</span>
          </div>
        </div>
      </main>
    </div>
  );
}
