import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { verifyWebhookSignature } from "@/lib/billing/razorpay";

export const dynamic = "force-dynamic";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        status?: string;
        method?: string;
        error_code?: string | null;
        error_description?: string | null;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        status?: string;
      };
    };
  };
}

export async function POST(request: Request) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "RAZORPAY_WEBHOOK_SECRET is not configured" },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";

  if (!verifyWebhookSignature({ rawBody, signature, webhookSecret })) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: RazorpayWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const event = payload.event ?? "";
  const payment = payload.payload?.payment?.entity;
  const refund = payload.payload?.refund?.entity;
  const admin = supabaseAdmin();

  try {
    if (event === "payment.captured" && payment?.order_id && payment.id) {
      const { data: order } = await admin
        .from("subscription_orders")
        .select("id, status")
        .eq("razorpay_order_id", payment.order_id)
        .maybeSingle();

      if (order && order.status !== "account_created") {
        await admin
          .from("subscription_orders")
          .update({
            status: "paid",
            razorpay_payment_id: payment.id,
            paid_at: new Date().toISOString(),
            raw_metadata: {
              webhook_event: event,
              method: payment.method ?? null,
            },
          })
          .eq("id", order.id);
      }
    } else if (event === "payment.failed" && payment?.order_id) {
      const { data: order } = await admin
        .from("subscription_orders")
        .select("id, status")
        .eq("razorpay_order_id", payment.order_id)
        .maybeSingle();

      if (order && order.status === "created") {
        await admin
          .from("subscription_orders")
          .update({
            status: "failed",
            razorpay_payment_id: payment.id ?? null,
            raw_metadata: {
              webhook_event: event,
              error_code: payment.error_code ?? null,
              error_description: payment.error_description ?? null,
            },
          })
          .eq("id", order.id);
      }
    } else if (
      (event === "refund.processed" || event === "payment.refunded") &&
      (refund?.payment_id || payment?.id)
    ) {
      const targetPaymentId = refund?.payment_id ?? payment?.id;
      if (targetPaymentId) {
        await admin
          .from("subscription_orders")
          .update({
            status: "refunded",
            raw_metadata: {
              webhook_event: event,
              refund_id: refund?.id ?? null,
            },
          })
          .eq("razorpay_payment_id", targetPaymentId);

        await admin
          .from("accounts")
          .update({
            subscription_status: "cancelled",
          })
          .eq("razorpay_payment_id", targetPaymentId);
      }
    }
  } catch (err) {
    console.error("[POST /api/webhooks/razorpay] handler error:", err);
    return NextResponse.json(
      { error: "Failed to process webhook" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
