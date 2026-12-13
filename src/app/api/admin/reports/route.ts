import { NextResponse } from "next/server";
import { logAdminAction, requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";
import { getResendStatus } from "@/lib/email/resend";
import { sendMonthlyReportForAccount } from "@/lib/reports/send-monthly-report";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";

export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin();
    const url = new URL(request.url);
    const statusFilter = url.searchParams.get("status") ?? "all";

    let query = admin
      .from("monthly_report_history")
      .select(
        "id, account_id, report_month, recipient_email, is_test, status, resend_message_id, error_message, attempt_count, sent_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);

    if (
      statusFilter === "sent" ||
      statusFilter === "delivered" ||
      statusFilter === "bounced" ||
      statusFilter === "failed" ||
      statusFilter === "pending"
    ) {
      query = query.eq("status", statusFilter);
    }

    const [historyRes, accountsRes] = await Promise.all([
      query,
      admin.from("accounts").select("id, name"),
    ]);

    if (historyRes.error) {
      return NextResponse.json(
        { error: "Failed to load report history" },
        { status: 500 },
      );
    }

    const accountNames = new Map<string, string>();
    for (const a of accountsRes.data ?? []) {
      accountNames.set(a.id as string, a.name as string);
    }

    const history = (historyRes.data ?? []).map((row) => ({
      ...row,
      account_name: accountNames.get(row.account_id as string) ?? "Unknown",
    }));

    return NextResponse.json({
      resend: getResendStatus(),
      history,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requirePlatformAdmin("super_admin");
    const limit = checkRateLimit(
      `platformAdmin:sendReport:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as {
      accountId?: unknown;
      isTest?: unknown;
      reportMonth?: unknown;
    } | null;

    if (typeof body?.accountId !== "string" || !body.accountId) {
      return NextResponse.json(
        { error: "accountId is required" },
        { status: 400 },
      );
    }

    const res = await sendMonthlyReportForAccount({
      accountId: body.accountId,
      isTest: Boolean(body.isTest),
      reportMonth:
        typeof body.reportMonth === "string" ? body.reportMonth : undefined,
      triggeredBy: ctx.userId,
      adminClient: ctx.admin,
    });

    await logAdminAction({
      adminUserId: ctx.userId,
      adminEmail: ctx.email,
      action: "report.manual_send",
      targetType: "account",
      targetId: body.accountId,
      metadata: {
        isTest: Boolean(body.isTest),
        reportMonth: res.reportMonth,
        status: res.status,
      },
    });

    return NextResponse.json(res, { status: res.ok ? 200 : 422 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
