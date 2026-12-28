import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentAccount, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import {
  DEFAULT_SUBSCRIPTION_PLAN,
  createRazorpayOrder,
  findSubscriptionPlan,
  getRazorpayConfig,
  isRazorpayConfigured,
} from "@/lib/billing/razorpay";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ctx = await getCurrentAccount({ allowExpired: true });

    const body = (await request.json().catch(() => ({}))) as {
      plan?: unknown;
    };
    const rawPlan = typeof body?.plan === "string" ? body.plan.trim() : "";

    const config = getRazorpayConfig();
    if (!isRazorpayConfigured(config)) {
      return NextResponse.json(
        {
          error:
            "Razorpay payment gateway is not configured on this server yet. Please contact support.",
        },
        { status: 503 },
      );
    }

    const admin = supabaseAdmin();
    const [{ data: profile }, { data: accountRow }] = await Promise.all([
      admin
        .from("profiles")
        .select("full_name, email")
        .eq("user_id", ctx.userId)
        .maybeSingle(),
      admin
        .from("accounts")
        .select("subscription_plan")
        .eq("id", ctx.accountId)
        .maybeSingle(),
    ]);

    const selectedPlan = rawPlan
      ? findSubscriptionPlan(rawPlan)
      : (findSubscriptionPlan(
          (accountRow as { subscription_plan?: string | null } | null)
            ?.subscription_plan,
        ) ?? DEFAULT_SUBSCRIPTION_PLAN);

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
      (profile?.full_name as string | null)?.trim() || ctx.account.name || "WatBot User";
    const email = (profile?.email as string | null)?.trim().toLowerCase() || "";

    const receipt = `wbr_${crypto.randomBytes(6).toString("hex")}_${Date.now()
      .toString(36)
      .slice(-6)}`;

    const order = await createRazorpayOrder({
      receipt,
      amountPaise: selectedPlan.amountPaise,
      notes: {
        plan_key: selectedPlan.planKey,
        plan_code: selectedPlan.planCode,
        billing_period: selectedPlan.billingPeriod,
        flow: "renewal",
        account_id: ctx.accountId,
        user_id: ctx.userId,
        email,
      },
      config,
    });

    const { error: insertErr } = await admin.from("subscription_orders").insert({
      razorpay_order_id: order.id,
      email: email || `${ctx.userId}@watbot.local`,
      full_name: fullName,
      workspace_name: ctx.account.name,
      plan_code: selectedPlan.planCode,
      billing_period: selectedPlan.billingPeriod,
      amount_paise: selectedPlan.amountPaise,
      currency: selectedPlan.currency,
      status: "created",
      account_id: ctx.accountId,
      user_id: ctx.userId,
    });

    if (insertErr) {
      console.error(
        "[POST /api/billing/razorpay/create-renewal-order] insert error:",
        insertErr,
      );
      return NextResponse.json(
        { error: "Unable to create renewal order record." },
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
      email,
      fullName,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
