"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  MessageSquare,
  CheckCircle,
  UsersRound,
  CreditCard,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { BrandSupportFooter } from "@/components/brand/auth-brand-footer";
import { BRAND } from "@/lib/brand";

interface RazorpayPaymentSuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (
    event: "payment.failed",
    handler: (resp: { error?: { description?: string } }) => void,
  ) => void;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
  };
  handler: (response: RazorpayPaymentSuccess) => void | Promise<void>;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayCheckoutInstance;
  }
}

// `useSearchParams` opts the component out of static prerendering
// unless wrapped in Suspense — same pattern as /login.
export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupPageInner />
    </Suspense>
  );
}

function SignupPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // When the user lands here from `/join/<token>` we carry the
  // invite token in the query so it survives the signup → email
  // verification → redirect round-trip. Invited teammates join an
  // existing subscribed workspace without paying again.
  const inviteToken = searchParams.get("invite");
  const t = useTranslations("SignupPage");

  const [fullName, setFullName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "creating_order" | "checkout" | "verifying"
  >("idle");
  const [successMode, setSuccessMode] = useState<null | "invite" | "paid">(null);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [scriptError, setScriptError] = useState(false);
  const supabase = createClient();

  const loading = phase !== "idle";

  const handleInviteSignup = async () => {
    const next = `/join/${encodeURIComponent(inviteToken!)}`;
    const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

    const { error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
        },
        emailRedirectTo,
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setPhase("idle");
      return;
    }

    setSuccessMode("invite");
    setPhase("idle");
  };

  const handlePaidSignup = async () => {
    if (!window.Razorpay && !scriptLoaded && scriptError) {
      setError(t("gatewayLoadError"));
      setPhase("idle");
      return;
    }

    setPhase("creating_order");
    const orderRes = await fetch("/api/billing/razorpay/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: fullName.trim(),
        email: email.trim(),
        workspaceName: workspaceName.trim() || undefined,
      }),
    });

    const orderBody = (await orderRes.json()) as {
      error?: string;
      orderId?: string;
      amount?: number;
      currency?: string;
      keyId?: string;
      planName?: string;
    };

    if (!orderRes.ok || !orderBody.orderId || !orderBody.keyId) {
      setError(orderBody.error || "Unable to start Razorpay checkout.");
      setPhase("idle");
      return;
    }

    const RazorpayCtor = window.Razorpay;
    if (!RazorpayCtor) {
      setError(t("gatewayLoadError"));
      setPhase("idle");
      return;
    }

    setPhase("checkout");

    const rzp = new RazorpayCtor({
      key: orderBody.keyId,
      amount: orderBody.amount ?? 1499900,
      currency: orderBody.currency ?? "INR",
      name: BRAND.name,
      description: `${orderBody.planName ?? "WatBot Annual Plan"} (Annual)`,
      order_id: orderBody.orderId,
      prefill: {
        name: fullName.trim(),
        email: email.trim(),
      },
      notes: {
        plan: "watbot_annual",
        billing_period: "annual",
      },
      theme: {
        color: "#16A34A",
      },
      modal: {
        ondismiss: () => {
          setPhase((current) => {
            if (current === "checkout") {
              setError(t("paymentCancelled"));
              return "idle";
            }
            return current;
          });
        },
      },
      handler: async (paymentResp) => {
        setPhase("verifying");
        setError(null);
        try {
          const verifyRes = await fetch("/api/billing/razorpay/verify-signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpay_order_id: paymentResp.razorpay_order_id,
              razorpay_payment_id: paymentResp.razorpay_payment_id,
              razorpay_signature: paymentResp.razorpay_signature,
              fullName: fullName.trim(),
              email: email.trim(),
              password,
              workspaceName: workspaceName.trim() || undefined,
            }),
          });

          const verifyBody = (await verifyRes.json()) as {
            ok?: boolean;
            error?: string;
          };

          if (!verifyRes.ok || !verifyBody.ok) {
            setError(
              verifyBody.error ||
                "Payment verification failed. Contact support with your payment reference.",
            );
            setPhase("idle");
            return;
          }

          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

          if (!signInErr) {
            router.push("/dashboard");
            router.refresh();
            return;
          }

          setSuccessMode("paid");
          setPhase("idle");
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Unexpected error verifying payment.",
          );
          setPhase("idle");
        }
      },
    });

    rzp.on("payment.failed", (resp) => {
      setError(resp?.error?.description || t("paymentFailed"));
      setPhase("idle");
    });

    rzp.open();
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError(t("passwordsMismatch"));
      return;
    }

    if (password.length < 6) {
      setError(t("passwordTooShort"));
      return;
    }

    if (inviteToken) {
      setPhase("creating_order");
      await handleInviteSignup();
      return;
    }

    try {
      await handlePaidSignup();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to create subscription order.",
      );
      setPhase("idle");
    }
  };

  if (successMode) {
    const isPaid = successMode === "paid";
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8">
        <Link href="/" className="mb-6">
          <BrandLogo size="md" variant="full" />
        </Link>
        <Card className="w-full max-w-md border-border bg-card">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
              <CheckCircle className="h-6 w-6 text-primary" />
            </div>
            <CardTitle className="text-xl text-foreground">
              {isPaid ? t("paymentSuccessTitle") : t("checkEmailTitle")}
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {t.rich(isPaid ? "paymentSuccessDesc" : "checkEmailDesc", {
                email,
                strong: (chunks) => (
                  <span className="text-foreground">{chunks}</span>
                ),
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href={
                inviteToken
                  ? `/login?invite=${encodeURIComponent(inviteToken)}`
                  : "/login"
              }
            >
              <Button
                variant={isPaid ? "default" : "outline"}
                className={
                  isPaid
                    ? "w-full"
                    : "w-full border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                }
              >
                {t("backToSignIn")}
              </Button>
            </Link>
          </CardContent>
        </Card>
        <BrandSupportFooter />
      </div>
    );
  }

  const submitLabel = inviteToken
    ? phase === "idle"
      ? t("submit")
      : t("creating")
    : phase === "creating_order" || phase === "checkout"
      ? t("preparingCheckout")
      : phase === "verifying"
        ? t("verifyingPayment")
        : t("payAndCreate");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8">
      {!inviteToken ? (
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="afterInteractive"
          onLoad={() => setScriptLoaded(true)}
          onError={() => setScriptError(true)}
        />
      ) : null}

      <Link href="/" className="mb-6">
        <BrandLogo size="md" variant="full" />
      </Link>
      <Card className="w-full max-w-md border-border bg-card">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            {inviteToken ? (
              <UsersRound className="h-6 w-6 text-primary" />
            ) : (
              <MessageSquare className="h-6 w-6 text-primary" />
            )}
          </div>
          <CardTitle className="text-xl text-foreground">
            {inviteToken ? t("titleJoin") : t("title")}
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {inviteToken ? t("descJoin") : t("desc")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!inviteToken ? (
            <div className="mb-5 rounded-xl border border-primary/25 bg-primary/5 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    {t("planBadge")}
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-foreground">
                    {t("planTitle")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-bold text-foreground">
                    {t("planPrice")}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {t("planPeriod")}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {t("planSummary")}
              </p>
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="size-3.5 shrink-0" />
                <span>{t("planSecurityNote")}</span>
              </div>
            </div>
          ) : null}
          <form onSubmit={handleSignup} className="flex flex-col gap-4">
            {error && (
              <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="fullName" className="text-muted-foreground">
                {t("fullNameLabel")}
              </Label>
              <Input
                id="fullName"
                type="text"
                placeholder={t("fullNamePlaceholder")}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
              />
            </div>

            {!inviteToken ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="workspaceName" className="text-muted-foreground">
                  {t("workspaceLabel")}
                </Label>
                <Input
                  id="workspaceName"
                  type="text"
                  placeholder={t("workspacePlaceholder")}
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
                />
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <Label htmlFor="email" className="text-muted-foreground">
                {t("emailLabel")}
              </Label>
              <Input
                id="email"
                type="email"
                placeholder={t("emailPlaceholder")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="password" className="text-muted-foreground">
                {t("passwordLabel")}
              </Label>
              <Input
                id="password"
                type="password"
                placeholder={t("passwordPlaceholder")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirmPassword" className="text-muted-foreground">
                {t("confirmPasswordLabel")}
              </Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder={t("confirmPasswordPlaceholder")}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="mt-2 h-10 w-full gap-2 bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : !inviteToken ? (
                <CreditCard className="size-4" />
              ) : null}
              {submitLabel}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {t("haveAccount")}{" "}
            <Link
              href={
                inviteToken
                  ? `/login?invite=${encodeURIComponent(inviteToken)}`
                  : "/login"
              }
              className="text-primary hover:text-primary/80"
            >
              {t("signIn")}
            </Link>
          </p>
        </CardContent>
      </Card>
      <BrandSupportFooter />
    </div>
  );
}
