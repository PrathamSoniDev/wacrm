import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { isResendConfigured, sendResendEmail } from "@/lib/email/resend";
import {
  collectMonthlyReportMetrics,
  getPreviousCalendarMonthRange,
  resolveReportTimeZone,
} from "./monthly-metrics";
import { renderMonthlyReportEmail } from "./monthly-template";

export interface SendMonthlyReportInput {
  accountId: string;
  isTest?: boolean;
  reportMonth?: string;
  triggeredBy?: string | null;
  recipientOverride?: string | null;
  retryHistoryId?: string | null;
  siteUrl?: string;
  now?: Date;
  adminClient?: SupabaseClient;
}

export interface SendMonthlyReportResult {
  ok: boolean;
  skippedDuplicate?: boolean;
  historyId?: string;
  resendMessageId?: string;
  recipientEmail?: string;
  reportMonth: string;
  status: "sent" | "failed" | "skipped";
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendMonthlyReportForAccount(
  input: SendMonthlyReportInput,
): Promise<SendMonthlyReportResult> {
  const admin = input.adminClient ?? supabaseAdmin();
  const isTest = Boolean(input.isTest);
  const now = input.now ?? new Date();

  const [accountRes, prefRes] = await Promise.all([
    admin
      .from("accounts")
      .select("id, name, owner_user_id, status")
      .eq("id", input.accountId)
      .maybeSingle(),
    admin
      .from("monthly_report_preferences")
      .select("enabled, recipient_email, timezone")
      .eq("account_id", input.accountId)
      .maybeSingle(),
  ]);

  if (!accountRes.data) {
    return {
      ok: false,
      reportMonth: input.reportMonth ?? "",
      status: "failed",
      error: "Workspace not found",
    };
  }

  const timeZone = resolveReportTimeZone(
    (prefRes.data?.timezone as string | null) ?? undefined,
  );
  const period = getPreviousCalendarMonthRange(now, timeZone, input.reportMonth);

  // Resolve recipient email: explicit override -> preference -> owner profile email
  let recipientEmail =
    input.recipientOverride?.trim() ||
    (prefRes.data?.recipient_email as string | null)?.trim() ||
    "";

  if (!recipientEmail && accountRes.data.owner_user_id) {
    const { data: ownerProfile } = await admin
      .from("profiles")
      .select("email")
      .eq("user_id", accountRes.data.owner_user_id)
      .maybeSingle();
    recipientEmail = (ownerProfile?.email as string | null)?.trim() || "";
  }

  if (!recipientEmail || !EMAIL_RE.test(recipientEmail)) {
    return {
      ok: false,
      reportMonth: period.reportMonth,
      status: "failed",
      error: "No valid recipient email configured for this workspace",
    };
  }

  let historyId: string | undefined;
  let attemptCount = 1;

  if (input.retryHistoryId) {
    const { data: retryRow } = await admin
      .from("monthly_report_history")
      .select("id, attempt_count, status")
      .eq("id", input.retryHistoryId)
      .eq("account_id", input.accountId)
      .maybeSingle();

    if (!retryRow) {
      return {
        ok: false,
        reportMonth: period.reportMonth,
        status: "failed",
        error: "Report history record not found",
      };
    }

    historyId = retryRow.id as string;
    attemptCount = ((retryRow.attempt_count as number | null) ?? 1) + 1;

    await admin
      .from("monthly_report_history")
      .update({
        status: "pending",
        attempt_count: attemptCount,
        recipient_email: recipientEmail,
        error_message: null,
      })
      .eq("id", historyId);
  } else if (!isTest) {
    // Check idempotency for scheduled monthly report
    const { data: existing } = await admin
      .from("monthly_report_history")
      .select("id, status, attempt_count, resend_message_id")
      .eq("account_id", input.accountId)
      .eq("report_month", period.reportMonth)
      .eq("is_test", false)
      .maybeSingle();

    if (existing) {
      if (
        existing.status === "sent" ||
        existing.status === "delivered" ||
        existing.status === "pending"
      ) {
        return {
          ok: true,
          skippedDuplicate: true,
          historyId: existing.id as string,
          resendMessageId:
            (existing.resend_message_id as string | null) ?? undefined,
          recipientEmail,
          reportMonth: period.reportMonth,
          status: "skipped",
        };
      }
      historyId = existing.id as string;
      attemptCount = ((existing.attempt_count as number | null) ?? 1) + 1;
      await admin
        .from("monthly_report_history")
        .update({
          status: "pending",
          attempt_count: attemptCount,
          recipient_email: recipientEmail,
          error_message: null,
        })
        .eq("id", historyId);
    } else {
      const { data: inserted, error: insertErr } = await admin
        .from("monthly_report_history")
        .insert({
          account_id: input.accountId,
          report_month: period.reportMonth,
          period_start: period.periodStart.toISOString(),
          period_end: period.periodEnd.toISOString(),
          recipient_email: recipientEmail,
          is_test: false,
          status: "pending",
          attempt_count: 1,
          triggered_by: input.triggeredBy ?? null,
        })
        .select("id")
        .single();

      if (insertErr) {
        // Unique index conflict -> concurrent run already claimed this month
        if ((insertErr as { code?: string }).code === "23505") {
          return {
            ok: true,
            skippedDuplicate: true,
            recipientEmail,
            reportMonth: period.reportMonth,
            status: "skipped",
          };
        }
        return {
          ok: false,
          recipientEmail,
          reportMonth: period.reportMonth,
          status: "failed",
          error: insertErr.message,
        };
      }
      historyId = inserted?.id as string | undefined;
    }
  } else {
    const { data: inserted } = await admin
      .from("monthly_report_history")
      .insert({
        account_id: input.accountId,
        report_month: period.reportMonth,
        period_start: period.periodStart.toISOString(),
        period_end: period.periodEnd.toISOString(),
        recipient_email: recipientEmail,
        is_test: true,
        status: "pending",
        attempt_count: 1,
        triggered_by: input.triggeredBy ?? null,
      })
      .select("id")
      .single();

    historyId = inserted?.id as string | undefined;
  }

  const metrics = await collectMonthlyReportMetrics(
    admin,
    input.accountId,
    period,
  );
  const email = renderMonthlyReportEmail(metrics, {
    isTest,
    siteUrl: input.siteUrl,
  });

  if (!isResendConfigured()) {
    const msg =
      "Resend is not configured (RESEND_API_KEY / RESEND_FROM_EMAIL missing).";
    if (historyId) {
      await admin
        .from("monthly_report_history")
        .update({
          status: "failed",
          error_message: msg,
          metrics_snapshot: metrics,
        })
        .eq("id", historyId);
    }
    return {
      ok: false,
      historyId,
      recipientEmail,
      reportMonth: period.reportMonth,
      status: "failed",
      error: msg,
    };
  }

  const sendRes = await sendResendEmail({
    to: recipientEmail,
    subject: email.subject,
    html: email.html,
    text: email.text,
    replyTo: BRAND.email,
    idempotencyKey: isTest
      ? undefined
      : `watbot-monthly-${input.accountId}-${period.reportMonth}-a${attemptCount}`,
  });

  if (!sendRes.ok) {
    const errMsg = sendRes.error ?? "Email delivery failed";
    if (historyId) {
      await admin
        .from("monthly_report_history")
        .update({
          status: "failed",
          error_message: errMsg,
          metrics_snapshot: metrics,
        })
        .eq("id", historyId);
    }
    return {
      ok: false,
      historyId,
      recipientEmail,
      reportMonth: period.reportMonth,
      status: "failed",
      error: errMsg,
    };
  }

  if (historyId) {
    await admin
      .from("monthly_report_history")
      .update({
        status: "sent",
        resend_message_id: sendRes.id ?? null,
        sent_at: new Date().toISOString(),
        error_message: null,
        metrics_snapshot: metrics,
      })
      .eq("id", historyId);
  }

  return {
    ok: true,
    historyId,
    resendMessageId: sendRes.id,
    recipientEmail,
    reportMonth: period.reportMonth,
    status: "sent",
  };
}
