import { NextResponse } from "next/server";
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
    let body: {
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
      fullName?: unknown;
      email?: unknown;
      password?: unknown;
      workspaceName?: unknown;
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
    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const workspaceName =
      typeof body.workspaceName === "string"
        ? body.workspaceName.trim().slice(0, 120)
        : "";

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json(
        { error: "Missing Razorpay payment confirmation fields." },
        { status: 400 },
      );
    }

    if (!fullName || !email || password.length < 6) {
      return NextResponse.json(
        { error: "Valid name, email, and password (6+ characters) are required." },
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
      .select(
        "id, email, full_name, workspace_name, plan_code, billing_period, amount_paise, currency, status, account_id, user_id, period_end",
      )
      .eq("razorpay_order_id", orderId)
      .maybeSingle();

    if (orderErr) {
      console.error("[verify-signup] order lookup error:", orderErr);
      return NextResponse.json(
        { error: "Unable to verify subscription order." },
        { status: 500 },
      );
    }

    if (!orderRow) {
      return NextResponse.json(
        { error: "Subscription order not found." },
        { status: 404 },
      );
    }

    if ((orderRow.email as string).trim().toLowerCase() !== email) {
      return NextResponse.json(
        { error: "Signup email does not match the payment order." },
        { status: 400 },
      );
    }

    // Idempotent replay: if this order already created the workspace, return success.
    if (orderRow.status === "account_created" && orderRow.user_id) {
      return NextResponse.json({
        ok: true,
        alreadyCreated: true,
        accountId: orderRow.account_id,
        subscriptionEndsAt: orderRow.period_end,
      });
    }

    // Double-check live payment state directly with Razorpay REST API.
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

    await admin
      .from("subscription_orders")
      .update({
        razorpay_payment_id: paymentId,
        status: "paid",
        paid_at: now.toISOString(),
        raw_metadata: {
          method: payment.method ?? null,
          razorpay_status: payment.status,
        },
      })
      .eq("id", orderRow.id);

    // Create the confirmed user via Supabase Admin API so checkout completion
    // activates access immediately without a second verification round-trip.
    const { data: createdAuth, error: authErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
        },
      });

    if (authErr || !createdAuth.user) {
      const msg = authErr?.message || "Failed to provision user account.";
      const isConflict = /already/i.test(msg);
      console.error("[verify-signup] createUser failed:", msg);
      return NextResponse.json(
        { error: msg },
        { status: isConflict ? 409 : 500 },
      );
    }

    const userId = createdAuth.user.id;
    const resolvedWorkspaceName =
      workspaceName || (orderRow.workspace_name as string | null) || fullName;

    // Resolve the workspace created by `handle_new_user()` trigger.
    const { data: profileRow } = await admin
      .from("profiles")
      .select("account_id")
      .eq("user_id", userId)
      .maybeSingle();

    let accountId = (profileRow?.account_id as string | null) ?? null;

    if (!accountId) {
      const { data: fallbackAccount, error: acctCreateErr } = await admin
        .from("accounts")
        .insert({
          name: resolvedWorkspaceName,
          owner_user_id: userId,
        })
        .select("id")
        .single();

      if (acctCreateErr || !fallbackAccount) {
        console.error("[verify-signup] fallback account create error:", acctCreateErr);
        return NextResponse.json(
          { error: "Payment captured, but workspace provisioning failed." },
          { status: 500 },
        );
      }
      accountId = fallbackAccount.id as string;

      await admin.from("profiles").upsert(
        {
          user_id: userId,
          full_name: fullName,
          email,
          account_id: accountId,
          account_role: "owner",
        },
        { onConflict: "user_id" },
      );
    }

    const { error: acctUpdateErr } = await admin
      .from("accounts")
      .update({
        name: resolvedWorkspaceName,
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
      .eq("id", accountId);

    if (acctUpdateErr) {
      console.error("[verify-signup] account subscription update error:", acctUpdateErr);
      return NextResponse.json(
        { error: "Account created, but failed to save subscription period." },
        { status: 500 },
      );
    }

    await admin
      .from("subscription_orders")
      .update({
        status: "account_created",
        account_id: accountId,
        user_id: userId,
        period_start: startsAt,
        period_end: endsAt,
      })
      .eq("id", orderRow.id);

    try {
      await admin.from("platform_activity_logs").insert({
        admin_user_id: userId,
        admin_email: email,
        action: `subscription.${plan.planKey}_monthly_paid`,
        target_type: "account",
        target_id: accountId,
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
      console.error("[verify-signup] audit log warning:", logErr);
    }

    return NextResponse.json({
      ok: true,
      accountId,
      planKey: plan.planKey,
      subscriptionEndsAt: endsAt,
    });
  } catch (err) {
    console.error("[POST /api/billing/razorpay/verify-signup] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to verify Razorpay payment.",
      },
      { status: 500 },
    );
  }
}
