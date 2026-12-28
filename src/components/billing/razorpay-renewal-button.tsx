"use client";

import { useState } from "react";
import Script from "next/script";
import { CreditCard, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import {
  SUBSCRIPTION_PLANS,
  type SubscriptionPlanKey,
} from "@/lib/billing/razorpay";
import { cn } from "@/lib/utils";

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayModalOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; email?: string };
  notes?: Record<string, string>;
  theme?: { color?: string };
  modal?: { ondismiss?: () => void };
  handler: (response: RazorpaySuccessResponse) => void | Promise<void>;
}

interface RazorpayInstance {
  open: () => void;
  on: (
    event: "payment.failed",
    handler: (resp: { error?: { description?: string } }) => void,
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayModalOptions) => RazorpayInstance;
  }
}

export function RazorpayRenewalButton({
  planKey = "starter",
  label,
  size = "default",
  variant = "default",
  className,
  onSuccess,
}: {
  planKey?: SubscriptionPlanKey;
  label?: string;
  size?: "sm" | "default" | "lg";
  variant?: "default" | "outline" | "secondary";
  className?: string;
  onSuccess?: () => void | Promise<void>;
}) {
  const t = useTranslations("Trial");
  const router = useRouter();
  const [phase, setPhase] = useState<"idle" | "creating" | "verifying">("idle");
  const [scriptError, setScriptError] = useState(false);

  const selectedPlan = SUBSCRIPTION_PLANS[planKey];
  const busy = phase !== "idle";

  const startRenewal = async () => {
    if (busy) return;
    if (!window.Razorpay && scriptError) {
      toast.error(t("gatewayError"));
      return;
    }

    setPhase("creating");
    try {
      const orderRes = await fetch("/api/billing/razorpay/create-renewal-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planKey }),
      });
      const orderBody = (await orderRes.json()) as {
        error?: string;
        orderId?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
        planName?: string;
        email?: string;
        fullName?: string;
      };

      if (!orderRes.ok || !orderBody.orderId || !orderBody.keyId) {
        toast.error(orderBody.error || t("renewFailed"));
        setPhase("idle");
        return;
      }

      const RazorpayCtor = window.Razorpay;
      if (!RazorpayCtor) {
        toast.error(t("gatewayError"));
        setPhase("idle");
        return;
      }

      const rzp = new RazorpayCtor({
        key: orderBody.keyId,
        amount: orderBody.amount ?? selectedPlan.amountPaise,
        currency: orderBody.currency ?? "INR",
        name: BRAND.name,
        description: `${orderBody.planName ?? selectedPlan.planName} (Monthly)`,
        order_id: orderBody.orderId,
        prefill: {
          name: orderBody.fullName || undefined,
          email: orderBody.email || undefined,
        },
        notes: {
          plan: selectedPlan.planCode,
          plan_key: planKey,
          flow: "renewal",
        },
        theme: { color: "#00C875" },
        modal: {
          ondismiss: () => {
            setPhase((curr) => {
              if (curr === "creating") {
                toast.info(t("cancelled"));
                return "idle";
              }
              return curr;
            });
          },
        },
        handler: async (resp) => {
          setPhase("verifying");
          try {
            const verifyRes = await fetch(
              "/api/billing/razorpay/verify-renewal",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  razorpay_order_id: resp.razorpay_order_id,
                  razorpay_payment_id: resp.razorpay_payment_id,
                  razorpay_signature: resp.razorpay_signature,
                }),
              },
            );
            const verifyBody = (await verifyRes.json()) as {
              ok?: boolean;
              error?: string;
            };
            if (!verifyRes.ok || !verifyBody.ok) {
              toast.error(verifyBody.error || t("renewFailed"));
              setPhase("idle");
              return;
            }
            toast.success(t("renewSuccess"));
            if (onSuccess) {
              await onSuccess();
            }
            router.refresh();
          } catch {
            toast.error(t("renewFailed"));
          } finally {
            setPhase("idle");
          }
        },
      });

      rzp.on("payment.failed", (resp) => {
        toast.error(resp?.error?.description || t("renewFailed"));
        setPhase("idle");
      });

      rzp.open();
    } catch {
      toast.error(t("renewFailed"));
      setPhase("idle");
    }
  };

  return (
    <>
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="afterInteractive"
        onError={() => setScriptError(true)}
      />
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={busy}
        onClick={startRenewal}
        className={cn("gap-2 font-semibold", className)}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <CreditCard className="size-4" />
        )}
        {phase === "creating"
          ? t("processing")
          : phase === "verifying"
            ? t("verifying")
            : (label ?? t("upgradeCta"))}
      </Button>
    </>
  );
}
