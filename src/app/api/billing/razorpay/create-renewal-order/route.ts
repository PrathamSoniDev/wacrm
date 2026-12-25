import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentAccount, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import {
  ANNUAL_SUBSCRIPTION,
  createRazorpayOrder,
  getRazorpayConfig,
  isRazorpayConfigured,
} from "@/lib/billing/razorpay";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const ctx = await getCurrentAccount({ allowExpired: true });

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
    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("user_id", ctx.userId)
      .maybeSingle();

    const fullName =
      (profile?.full_name as string | null)?.trim() || ctx.account.name || "WatBot User";
    const email = (profile?.email as string | null)?.trim().toLowerCase() || "";

    const receipt = `wbr_${crypto.randomBytes(6).toString("hex")}_${Date.now()
      .toString(36)
      .slice(-6)}`;

    const order = await createRazorpayOrder({
      receipt,
      notes: {
        plan_code: ANNUAL_SUBSCRIPTION.planCode,
        billing_period: ANNUAL_SUBSCRIPTION.billingPeriod,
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
      plan_code: ANNUAL_SUBSCRIPTION.planCode,
      billing_period: ANNUAL_SUBSCRIPTION.billingPeriod,
      amount_paise: ANNUAL_SUBSCRIPTION.amountPaise,
      currency: ANNUAL_SUBSCRIPTION.currency,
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
      amount: ANNUAL_SUBSCRIPTION.amountPaise,
      amountInr: ANNUAL_SUBSCRIPTION.amountInr,
      currency: ANNUAL_SUBSCRIPTION.currency,
      keyId: config.keyId,
      planName: ANNUAL_SUBSCRIPTION.planName,
      billingPeriod: ANNUAL_SUBSCRIPTION.billingPeriod,
      formattedPrice: ANNUAL_SUBSCRIPTION.formattedPrice,
      email,
      fullName,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
