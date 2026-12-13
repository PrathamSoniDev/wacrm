import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { getResendStatus } from "@/lib/email/resend";
import {
  DEFAULT_REPORT_TIMEZONE,
  isValidTimeZone,
} from "@/lib/reports/monthly-metrics";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET() {
  try {
    const ctx = await requireRole("admin");

    const [prefRes, ownerRes, historyRes] = await Promise.all([
      ctx.supabase
        .from("monthly_report_preferences")
        .select("enabled, recipient_email, timezone, updated_at")
        .eq("account_id", ctx.accountId)
        .maybeSingle(),
      ctx.supabase
        .from("profiles")
        .select("email")
        .eq("account_id", ctx.accountId)
        .eq("account_role", "owner")
        .maybeSingle(),
      ctx.supabase
        .from("monthly_report_history")
        .select(
          "id, report_month, recipient_email, is_test, status, resend_message_id, error_message, attempt_count, sent_at, created_at",
        )
        .eq("account_id", ctx.accountId)
        .order("created_at", { ascending: false })
        .limit(12),
    ]);

    const ownerEmail = (ownerRes.data?.email as string | null) ?? null;
    const pref = prefRes.data;

    return NextResponse.json({
      preferences: {
        enabled: pref ? Boolean(pref.enabled) : true,
        recipient_email: (pref?.recipient_email as string | null) ?? null,
        effective_recipient:
          (pref?.recipient_email as string | null) || ownerEmail || null,
        timezone:
          (pref?.timezone as string | null) ?? DEFAULT_REPORT_TIMEZONE,
        updated_at: (pref?.updated_at as string | null) ?? null,
      },
      history: historyRes.data ?? [],
      resendConfigured: getResendStatus().configured,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole("admin");
    const body = (await request.json().catch(() => null)) as {
      enabled?: unknown;
      recipient_email?: unknown;
      timezone?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    let recipientEmail: string | null = null;
    if (typeof body.recipient_email === "string") {
      const trimmed = body.recipient_email.trim();
      if (trimmed) {
        if (!EMAIL_RE.test(trimmed)) {
          return NextResponse.json(
            { error: "Please enter a valid recipient email address" },
            { status: 400 },
          );
        }
        recipientEmail = trimmed;
      }
    }

    const timezone =
      typeof body.timezone === "string" && isValidTimeZone(body.timezone.trim())
        ? body.timezone.trim()
        : DEFAULT_REPORT_TIMEZONE;

    const enabled =
      typeof body.enabled === "boolean" ? body.enabled : true;

    const { data, error } = await ctx.supabase
      .from("monthly_report_preferences")
      .upsert(
        {
          account_id: ctx.accountId,
          enabled,
          recipient_email: recipientEmail,
          timezone,
          updated_by: ctx.userId,
        },
        { onConflict: "account_id" },
      )
      .select("enabled, recipient_email, timezone, updated_at")
      .single();

    if (error) {
      return NextResponse.json(
        { error: "Failed to save report preferences" },
        { status: 500 },
      );
    }

    return NextResponse.json({ preferences: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
