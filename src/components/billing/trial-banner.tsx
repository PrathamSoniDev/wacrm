"use client";

import { Clock, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { RazorpayRenewalButton } from "@/components/billing/razorpay-renewal-button";
import { cn } from "@/lib/utils";

export function TrialBanner() {
  const { subscriptionAccess, refreshProfile } = useAuth();
  const t = useTranslations("Trial");

  if (subscriptionAccess.status !== "trialing") return null;

  const days = subscriptionAccess.daysRemaining ?? 7;
  const urgent = days <= 2;

  return (
    <div
      className={cn(
        "mb-4 flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
        urgent
          ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100"
          : "border-primary/30 bg-primary/8 text-foreground",
      )}
    >
      <div className="flex items-start gap-3 sm:items-center">
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
            urgent
              ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
              : "bg-primary/15 text-primary",
          )}
        >
          {urgent ? (
            <Clock className="size-4" aria-hidden="true" />
          ) : (
            <Sparkles className="size-4" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {t("bannerTitle")} · {t("bannerDaysLeft", { days })}
          </p>
          {urgent ? (
            <p className="text-xs text-muted-foreground">{t("bannerUrgent")}</p>
          ) : null}
        </div>
      </div>

      <RazorpayRenewalButton
        planKey="starter"
        size="sm"
        label="Upgrade — from ₹499/mo"
        className="shrink-0"
        onSuccess={refreshProfile}
      />
    </div>
  );
}
