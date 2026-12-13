import { NextResponse } from "next/server";
import { logAdminAction, requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";
import { sendMonthlyReportForAccount } from "@/lib/reports/send-monthly-report";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requirePlatformAdmin("super_admin");
    const limit = checkRateLimit(
      `platformAdmin:retryReport:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { id } = await context.params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid report ID" }, { status: 400 });
    }

    const { data: row } = await ctx.admin
      .from("monthly_report_history")
      .select("id, account_id, report_month, is_test, recipient_email")
      .eq("id", id)
      .maybeSingle();

    if (!row) {
      return NextResponse.json(
        { error: "Report history item not found" },
        { status: 404 },
      );
    }

    const res = await sendMonthlyReportForAccount({
      accountId: row.account_id as string,
      isTest: Boolean(row.is_test),
      reportMonth: row.report_month as string,
      recipientOverride: row.recipient_email as string,
      retryHistoryId: id,
      triggeredBy: ctx.userId,
      adminClient: ctx.admin,
    });

    await logAdminAction({
      adminUserId: ctx.userId,
      adminEmail: ctx.email,
      action: "report.retried",
      targetType: "monthly_report_history",
      targetId: id,
      metadata: {
        accountId: row.account_id,
        reportMonth: row.report_month,
        status: res.status,
      },
    });

    return NextResponse.json(res, { status: res.ok ? 200 : 422 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
