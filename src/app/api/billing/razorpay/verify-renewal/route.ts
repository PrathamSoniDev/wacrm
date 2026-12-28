import { NextResponse } from "next/server";
import { getCurrentAccount, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import {
  SUBSCRIPTION_PLANS,
  captureRazorpayPayment,
  computeMonthlyPeriod,
  fetchRazorpayPayment,
  findSubscriptionPlan,
  getRazorpayConfig,
  isRazorpayConfigured,
  verifyCheckoutSignature,
} from "@/lib/billing/razorpay";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ctx = await getCurrentAccount({ allowExpired: true });

    let body: {
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
    };

    try {
      body = (await request.json()) as typeof body;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const orderId =
      typeof body.razorpay_order_id === "string"
        ? body.razorpay_order_id.trim()
        : "";
    const paymentId =
      typeof body.razorpay_payment_id === "string"
        ? body.razorpay_payment_id.trim()
        : "";
    const signature =
      typeof body.razorpay_signature === "string"
        ? body.razorpay_signature.trim()
        : "";

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json(
        { error: "Missing Razorpay payment confirmation fields." },
        { status: 400 },
      );
    }

    const config = getRazorpayConfig();
    if (!isRazorpayConfigured(config)) {
      return NextResponse.json(
        { error: "Razorpay gateway is not configured." },
        { status: 503 },
      );
    }

    const sigValid = verifyCheckoutSignature({
      orderId,
      paymentId,
      signature,
      secret: config.keySecret,
    });
    if (!sigValid) {
      return NextResponse.json(
        { error: "Invalid Razorpay payment signature." },
        { status: 400 },
      );
    }

    const admin = supabaseAdmin();
    const { data: orderRow, error: orderErr } = await admin
      .from("subscription_orders")
      .select("id, account_id, status, period_end, email, plan_code, amount_paise, billing_period")
      .eq("razorpay_order_id", orderId)
      .maybeSingle();

    if (orderErr) {
      console.error("[verify-renewal] order lookup error:", orderErr);
      return NextResponse.json(
        { error: "Unable to verify renewal order." },
        { status: 500 },
      );
    }

    if (!orderRow) {
      return NextResponse.json(
        { error: "Renewal order not found." },
        { status: 404 },
      );
    }

    if (orderRow.account_id !== ctx.accountId) {
      return NextResponse.json(
        { error: "This renewal order does not belong to your workspace." },
        { status: 403 },
      );
    }

    if (orderRow.status === "account_created") {
      return NextResponse.json({
        ok: true,
        alreadyRenewed: true,
        accountId: ctx.accountId,
        subscriptionEndsAt: orderRow.period_end,
      });
    }

    const plan =
      findSubscriptionPlan(
        (orderRow as { plan_code?: string | null }).plan_code,
      ) ??
      ((orderRow as { amount_paise?: number | null }).amount_paise ===
      SUBSCRIPTION_PLANS.pro.amountPaise
        ? SUBSCRIPTION_PLANS.pro
        : SUBSCRIPTION_PLANS.starter);

    let payment = await fetchRazorpayPayment(paymentId, config);
    if (payment.order_id && payment.order_id !== orderId) {
      return NextResponse.json(
        { error: "Payment does not belong to this order." },
        { status: 400 },
      );
    }
    if (
      payment.amount !== plan.amountPaise ||
      payment.currency !== plan.currency
    ) {
      return NextResponse.json(
        {
          error: `Paid amount or currency does not match ${plan.formattedPrice} INR.`,
        },
        { status: 400 },
      );
    }

    if (payment.status === "authorized") {
      payment = await captureRazorpayPayment(
        paymentId,
        plan.amountPaise,
        config,
      );
    }

    if (payment.status !== "captured") {
      await admin
        .from("subscription_orders")
        .update({
          razorpay_payment_id: paymentId,
          status: payment.status === "failed" ? "failed" : "created",
          raw_metadata: {
            flow: "renewal",
            razorpay_status: payment.status,
            error_code: payment.error_code ?? null,
            error_description: payment.error_description ?? null,
          },
        })
        .eq("id", orderRow.id);

      return NextResponse.json(
        { error: "Payment was not captured. Please retry payment." },
        { status: 402 },
      );
    }

    const now = new Date();
    const { startsAt, endsAt } = computeMonthlyPeriod(now);

    const { error: acctUpdateErr } = await admin
      .from("accounts")
      .update({
        status: "active",
        subscription_plan: plan.planKey,
        subscription_status: "active",
        subscription_amount_inr: plan.amountInr,
        subscription_currency: plan.currency,
        subscription_starts_at: startsAt,
        subscription_ends_at: endsAt,
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
      })
      .eq("id", ctx.accountId);

    if (acctUpdateErr) {
      console.error("[verify-renewal] account update error:", acctUpdateErr);
      return NextResponse.json(
        { error: "Payment captured, but failed to activate subscription." },
        { status: 500 },
      );
    }

    await admin
      .from("subscription_orders")
      .update({
        razorpay_payment_id: paymentId,
        status: "account_created",
        paid_at: now.toISOString(),
        period_start: startsAt,
        period_end: endsAt,
        raw_metadata: {
          flow: "renewal",
          method: payment.method ?? null,
          razorpay_status: payment.status,
        },
      })
      .eq("id", orderRow.id);

    try {
      await admin.from("platform_activity_logs").insert({
        admin_user_id: ctx.userId,
        admin_email: (orderRow.email as string) || null,
        action: `subscription.${plan.planKey}_monthly_renewed`,
        target_type: "account",
        target_id: ctx.accountId,
        metadata: {
          plan_key: plan.planKey,
          plan_code: plan.planCode,
          billing_period: plan.billingPeriod,
          amount_inr: plan.amountInr,
          currency: plan.currency,
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          period_start: startsAt,
          period_end: endsAt,
        },
      });
    } catch (logErr) {
      console.error("[verify-renewal] audit log warning:", logErr);
    }

    return NextResponse.json({
      ok: true,
      accountId: ctx.accountId,
      planKey: plan.planKey,
      subscriptionEndsAt: endsAt,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
