"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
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
  Sparkles,
} from "lucide-react";
import { AuthSplitShell } from "@/components/auth/auth-split-shell";
import { BRAND } from "@/lib/brand";
import {
  SUBSCRIPTION_PLANS,
  type SubscriptionPlanKey,
} from "@/lib/billing/razorpay";
import { cn } from "@/lib/utils";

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
  prefill?: { name?: string; email?: string };
  notes?: Record<string, string>;
  theme?: { color?: string };
  modal?: { ondismiss?: () => void };
  handler: (response: RazorpayPaymentSuccess) => void | Promise<void>;
}

declare global {
  interface Window {
    Razorpay?: new (
      options: RazorpayCheckoutOptions,
    ) => RazorpayCheckoutInstance;
  }
}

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
  const inviteToken = searchParams.get("invite");
  const planParam = searchParams.get("plan")?.toLowerCase();
  const initialPlanKey: SubscriptionPlanKey =
    planParam === "pro" ? "pro" : "starter";
  const initialMode =
    planParam === "starter" || planParam === "pro" || planParam === "monthly"
      ? "paid"
      : "trial";
  const t = useTranslations("SignupPage");

  const [signupMode, setSignupMode] = useState<"trial" | "paid">(initialMode);
  const [selectedPlan, setSelectedPlan] =
    useState<SubscriptionPlanKey>(initialPlanKey);
  const activePlan = SUBSCRIPTION_PLANS[selectedPlan];
  const [fullName, setFullName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "creating_order" | "checkout" | "verifying"
  >("idle");
  const [successMode, setSuccessMode] = useState<
    null | "invite" | "paid" | "trial"
  >(null);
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
        data: { full_name: fullName.trim() },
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

  const handleTrialSignup = async () => {
    setPhase("creating_order");
    const res = await fetch("/api/billing/trial-signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        workspaceName: workspaceName.trim() || undefined,
      }),
    });

    const body = (await res.json()) as {
      ok?: boolean;
      error?: string;
    };

    if (!res.ok || !body.ok) {
      setError(body.error || "Unable to start your 7-day free trial.");
      setPhase("idle");
      return;
    }

    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (!signInErr) {
      window.location.href = "/dashboard";
      return;
    }

    setSuccessMode("trial");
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
        plan: selectedPlan,
      }),
    });

    const orderBody = (await orderRes.json()) as {
      error?: string;
      orderId?: string;
      amount?: number;
      currency?: string;
      keyId?: string;
      planName?: string;
      planKey?: SubscriptionPlanKey;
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
      amount: orderBody.amount ?? activePlan.amountPaise,
      currency: orderBody.currency ?? "INR",
      name: BRAND.name,
      description: `${orderBody.planName ?? activePlan.planName} (Monthly)`,
      order_id: orderBody.orderId,
      prefill: {
        name: fullName.trim(),
        email: email.trim(),
      },
      notes: {
        plan: activePlan.planCode,
        plan_key: selectedPlan,
        billing_period: "monthly",
      },
      theme: { color: "#00C875" },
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
      if (signupMode === "trial") {
        await handleTrialSignup();
      } else {
        await handlePaidSignup();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create your workspace.",
      );
      setPhase("idle");
    }
  };

  if (successMode) {
    const isPaid = successMode === "paid";
    const isTrial = successMode === "trial";
    return (
      <AuthSplitShell>
        <Card className="w-full border-border bg-card">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
              <CheckCircle className="h-6 w-6 text-primary" />
            </div>
            <CardTitle className="text-xl text-foreground">
              {isPaid
                ? t("paymentSuccessTitle")
                : isTrial
                  ? t("trialSuccessTitle")
                  : t("checkEmailTitle")}
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {t.rich(
                isPaid
                  ? "paymentSuccessDesc"
                  : isTrial
                    ? "trialSuccessDesc"
                    : "checkEmailDesc",
                {
                  email,
                  strong: (chunks) => (
                    <span className="text-foreground">{chunks}</span>
                  ),
                },
              )}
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
                variant={isPaid || isTrial ? "default" : "outline"}
                className={
                  isPaid || isTrial
                    ? "w-full"
                    : "w-full border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                }
              >
                {t("backToSignIn")}
              </Button>
            </Link>
          </CardContent>
        </Card>
      </AuthSplitShell>
    );
  }

  const submitLabel = inviteToken
    ? phase === "idle"
      ? t("submit")
      : t("creating")
    : signupMode === "trial"
      ? loading
        ? t("startingTrial")
        : t("startFreeTrial")
      : phase === "creating_order" || phase === "checkout"
        ? t("preparingCheckout")
        : phase === "verifying"
          ? t("verifyingPayment")
          : `Pay ${activePlan.formattedPrice}/mo & Create Account`;

  return (
    <AuthSplitShell>
      {!inviteToken && signupMode === "paid" ? (
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="afterInteractive"
          onLoad={() => setScriptLoaded(true)}
          onError={() => setScriptError(true)}
        />
      ) : null}

      <Card className="w-full border-border bg-card">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            {inviteToken ? (
              <UsersRound className="h-6 w-6 text-primary" />
            ) : signupMode === "trial" ? (
              <Sparkles className="h-6 w-6 text-primary" />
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
            <>
              <div
                role="tablist"
                aria-label="Signup plan option"
                className="mb-4 grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/60 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={signupMode === "trial"}
                  onClick={() => {
                    setSignupMode("trial");
                    setError(null);
                  }}
                  className={cn(
                    "rounded-md px-3 py-2 text-xs font-semibold transition-colors",
                    signupMode === "trial"
                      ? "bg-background text-primary shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t("tabFreeTrial")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={signupMode === "paid"}
                  onClick={() => {
                    setSignupMode("paid");
                    setError(null);
                  }}
                  className={cn(
                    "rounded-md px-3 py-2 text-xs font-semibold transition-colors",
                    signupMode === "paid"
                      ? "bg-background text-primary shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t("tabAnnualPlan")}
                </button>
              </div>

              {signupMode === "paid" ? (
                <div className="mb-3 grid grid-cols-2 gap-2">
                  {(["starter", "pro"] as const).map((key) => {
                    const p = SUBSCRIPTION_PLANS[key];
                    const active = selectedPlan === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setSelectedPlan(key);
                          setError(null);
                        }}
                        className={cn(
                          "rounded-xl border px-3 py-2.5 text-left transition-colors",
                          active
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border bg-muted/40 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-foreground">
                            {key === "starter" ? "Starter" : "Pro"}
                          </span>
                          {key === "pro" ? (
                            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                              Popular
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-base font-bold text-foreground">
                          {p.formattedPrice}
                          <span className="text-[11px] font-normal text-muted-foreground">
                            /mo
                          </span>
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className="mb-5 rounded-xl border border-primary/25 bg-primary/5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      {signupMode === "trial"
                        ? t("trialBadge")
                        : selectedPlan === "pro"
                          ? "Pro Plan · Most Popular"
                          : "Starter Plan"}
                    </span>
                    <p className="mt-1.5 text-sm font-semibold text-foreground">
                      {signupMode === "trial"
                        ? t("trialTitle")
                        : activePlan.planName}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xl font-bold text-foreground">
                      {signupMode === "trial"
                        ? t("trialPrice")
                        : activePlan.formattedPrice}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {signupMode === "trial"
                        ? t("trialPeriod")
                        : t("planPeriod")}
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {signupMode === "trial"
                    ? t("trialSummary")
                    : t("planSummary")}
                </p>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="size-3.5 shrink-0" />
                  <span>
                    {signupMode === "trial"
                      ? t("trialSecurityNote")
                      : t("planSecurityNote")}
                  </span>
                </div>
              </div>
            </>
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
                autoComplete="name"
                placeholder={t("fullNamePlaceholder")}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
              />
            </div>

            {!inviteToken ? (
              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="workspaceName"
                  className="text-muted-foreground"
                >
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
                autoComplete="email"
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
              <PasswordInput
                id="password"
                autoComplete="new-password"
                placeholder={t("passwordPlaceholder")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label
                htmlFor="confirmPassword"
                className="text-muted-foreground"
              >
                {t("confirmPasswordLabel")}
              </Label>
              <PasswordInput
                id="confirmPassword"
                autoComplete="new-password"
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
              ) : !inviteToken && signupMode === "paid" ? (
                <CreditCard className="size-4" />
              ) : !inviteToken && signupMode === "trial" ? (
                <Sparkles className="size-4" />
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
    </AuthSplitShell>
  );
}
