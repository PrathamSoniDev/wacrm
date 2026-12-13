import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";
import { sendMonthlyReportForAccount } from "@/lib/reports/send-monthly-report";

export async function POST(request: Request) {
  try {
    const ctx = await requireRole("admin");
    const limit = checkRateLimit(
      `reports:test:${ctx.accountId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => ({}))) as {
      recipientEmail?: unknown;
    };

    const recipientOverride =
      typeof body?.recipientEmail === "string" && body.recipientEmail.trim()
        ? body.recipientEmail.trim()
        : undefined;

    const result = await sendMonthlyReportForAccount({
      accountId: ctx.accountId,
      isTest: true,
      recipientOverride,
      triggeredBy: ctx.userId,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
