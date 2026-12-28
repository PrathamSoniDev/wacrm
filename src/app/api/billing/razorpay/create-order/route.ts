import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import {
  DEFAULT_SUBSCRIPTION_PLAN,
  createRazorpayOrder,
  findSubscriptionPlan,
  getRazorpayConfig,
  isRazorpayConfigured,
} from "@/lib/billing/razorpay";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    let body: {
      fullName?: unknown;
      email?: unknown;
      workspaceName?: unknown;
      plan?: unknown;
    };
    try {
      body = (await request.json()) as {
        fullName?: unknown;
        email?: unknown;
        workspaceName?: unknown;
        plan?: unknown;
      };
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const rawPlan =
      typeof body.plan === "string" ? body.plan.trim() : "";
    const selectedPlan = rawPlan
      ? findSubscriptionPlan(rawPlan)
      : DEFAULT_SUBSCRIPTION_PLAN;
    if (!selectedPlan) {
      return NextResponse.json(
        {
          error:
            "Invalid subscription plan. Choose Starter (₹499/mo) or Pro (₹899/mo).",
        },
        { status: 400 },
      );
    }

    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const workspaceName =
      typeof body.workspaceName === "string"
        ? body.workspaceName.trim().slice(0, 120)
        : "";

    if (!fullName || fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name is required." },
        { status: 400 },
      );
    }

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 },
      );
    }

    const config = getRazorpayConfig();
    if (!isRazorpayConfigured(config)) {
      return NextResponse.json(
        {
          error:
            "Razorpay payment gateway is not configured on this server yet. Please configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
        },
        { status: 503 },
      );
    }

    const admin = supabaseAdmin();
    const { data: existingProfile, error: profileErr } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", email)
      .maybeSingle();

    if (profileErr) {
      console.error("[POST /api/billing/razorpay/create-order] lookup error:", profileErr);
      return NextResponse.json(
        { error: "Unable to verify account availability." },
        { status: 500 },
      );
    }

    if (existingProfile) {
      return NextResponse.json(
        {
          error:
            "An account with this email already exists. Please sign in instead.",
        },
        { status: 409 },
      );
    }

    const receipt = `wb_${crypto.randomBytes(6).toString("hex")}_${Date.now()
      .toString(36)
      .slice(-6)}`;

    const order = await createRazorpayOrder({
      receipt,
      amountPaise: selectedPlan.amountPaise,
      notes: {
        plan_key: selectedPlan.planKey,
        plan_code: selectedPlan.planCode,
        billing_period: selectedPlan.billingPeriod,
        email,
        full_name: fullName.slice(0, 100),
        ...(workspaceName ? { workspace_name: workspaceName.slice(0, 100) } : {}),
      },
      config,
    });

    const { error: insertErr } = await admin.from("subscription_orders").insert({
      razorpay_order_id: order.id,
      email,
      full_name: fullName,
      workspace_name: workspaceName || null,
      plan_code: selectedPlan.planCode,
      billing_period: selectedPlan.billingPeriod,
      amount_paise: selectedPlan.amountPaise,
      currency: selectedPlan.currency,
      status: "created",
    });

    if (insertErr) {
      console.error(
        "[POST /api/billing/razorpay/create-order] DB insert error:",
        insertErr,
      );
      return NextResponse.json(
        {
          error:
            "Subscription order table is unavailable. Ensure database migration 062_razorpay_subscriptions.sql is applied.",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      orderId: order.id,
      amount: selectedPlan.amountPaise,
      amountInr: selectedPlan.amountInr,
      currency: selectedPlan.currency,
      keyId: config.keyId,
      planKey: selectedPlan.planKey,
      planCode: selectedPlan.planCode,
      planName: selectedPlan.planName,
      billingPeriod: selectedPlan.billingPeriod,
      formattedPrice: selectedPlan.formattedPrice,
    });
  } catch (err) {
    console.error("[POST /api/billing/razorpay/create-order] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to initialize Razorpay checkout.",
      },
      { status: 500 },
    );
  }
}
