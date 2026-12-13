import { NextResponse } from "next/server";
import { Resend } from "resend";
import { supabaseAdmin } from "@/lib/flows/admin-client";

const EVENT_STATUS_MAP: Record<string, "delivered" | "bounced" | "failed"> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.failed": "failed",
  "email.complained": "bounced",
};

export async function POST(request: Request) {
  const rawBody = await request.text();
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();

  if (!webhookSecret) {
    return NextResponse.json(
      { error: "Resend webhook secret not configured" },
      { status: 503 },
    );
  }

  const svixId = request.headers.get("svix-id") ?? "";
  const svixTimestamp = request.headers.get("svix-timestamp") ?? "";
  const svixSignature = request.headers.get("svix-signature") ?? "";

  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: "Missing webhook headers" }, { status: 400 });
  }

  let event: { type?: string; data?: { email_id?: string } };
  try {
    const resend = new Resend(process.env.RESEND_API_KEY?.trim() || "re_verify");
    event = resend.webhooks.verify({
      payload: rawBody,
      headers: {
        id: svixId,
        timestamp: svixTimestamp,
        signature: svixSignature,
      },
      webhookSecret,
    }) as { type?: string; data?: { email_id?: string } };
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const mappedStatus = event.type ? EVENT_STATUS_MAP[event.type] : undefined;
  const emailId = event.data?.email_id;

  if (mappedStatus && emailId) {
    await supabaseAdmin()
      .from("monthly_report_history")
      .update({ status: mappedStatus })
      .eq("resend_message_id", emailId);
  }

  return NextResponse.json({ received: true });
}
