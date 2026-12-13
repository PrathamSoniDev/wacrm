import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { isResendConfigured } from "@/lib/email/resend";
import { verifyCronRequest } from "@/lib/cron/verify-secret";
import {
  DEFAULT_REPORT_TIMEZONE,
  isLocalMonthlySendWindow,
} from "@/lib/reports/monthly-metrics";
import { sendMonthlyReportForAccount } from "@/lib/reports/send-monthly-report";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function handleCron(request: Request) {
  const authFailure = verifyCronRequest(request, [
    process.env.MONTHLY_REPORT_CRON_SECRET,
    process.env.CRON_SECRET,
    process.env.AUTOMATION_CRON_SECRET,
  ]);
  if (authFailure) return authFailure;

  if (!isResendConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        reason: "Resend is not configured (RESEND_API_KEY / RESEND_FROM_EMAIL)",
      },
      { status: 200 },
    );
  }

  const url = new URL(request.url);
  const forceWindow = url.searchParams.get("force") === "true";
  const now = new Date();
  const admin = supabaseAdmin();

  const [accountsRes, prefsRes] = await Promise.all([
    admin.from("accounts").select("id").eq("status", "active").limit(5000),
    admin
      .from("monthly_report_preferences")
      .select("account_id, enabled, timezone"),
  ]);

  if (accountsRes.error) {
    return NextResponse.json(
      { error: accountsRes.error.message },
      { status: 500 },
    );
  }

  const prefMap = new Map<
    string,
    { enabled: boolean; timezone: string }
  >();
  for (const p of prefsRes.data ?? []) {
    prefMap.set(p.account_id as string, {
      enabled: Boolean(p.enabled),
      timezone: (p.timezone as string | null) ?? DEFAULT_REPORT_TIMEZONE,
    });
  }

  let sent = 0;
  let skippedWindow = 0;
  let skippedDisabled = 0;
  let skippedDuplicate = 0;
  let failed = 0;

  for (const acct of accountsRes.data ?? []) {
    const accountId = acct.id as string;
    const pref = prefMap.get(accountId);
    if (pref && !pref.enabled) {
      skippedDisabled += 1;
      continue;
    }

    const tz = pref?.timezone ?? DEFAULT_REPORT_TIMEZONE;
    if (!forceWindow && !isLocalMonthlySendWindow(now, tz)) {
      skippedWindow += 1;
      continue;
    }

    const res = await sendMonthlyReportForAccount({
      accountId,
      isTest: false,
      now,
      adminClient: admin,
    });

    if (res.skippedDuplicate) {
      skippedDuplicate += 1;
    } else if (res.ok) {
      sent += 1;
    } else {
      failed += 1;
    }

    // Respect Resend's default 2 req/sec burst limit when fanning out across accounts.
    await sleep(550);
  }

  return NextResponse.json({
    ok: true,
    sent,
    skippedWindow,
    skippedDisabled,
    skippedDuplicate,
    failed,
  });
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
