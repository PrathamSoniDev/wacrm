import { NextResponse } from "next/server";
import { logAdminAction, requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";
import { getResendStatus } from "@/lib/email/resend";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";

export async function GET() {
  try {
    const { admin } = await requirePlatformAdmin();
    const { data, error } = await admin
      .from("platform_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: "Failed to load platform settings" },
        { status: 500 },
      );
    }

    const resendStatus = getResendStatus();
    const cronConfigured = Boolean(
      process.env.MONTHLY_REPORT_CRON_SECRET?.trim() ||
        process.env.CRON_SECRET?.trim() ||
        process.env.AUTOMATION_CRON_SECRET?.trim(),
    );

    return NextResponse.json({
      settings: data,
      integrations: {
        resendConfigured: resendStatus.configured,
        resendFromEmail: resendStatus.fromEmail,
        cronConfigured,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requirePlatformAdmin("super_admin");
    const limit = checkRateLimit(
      `platformAdmin:settings:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const allowedKeys = [
      "platform_name",
      "brand_subtitle",
      "brand_logo_url",
      "primary_color",
      "accent_color",
      "company_name",
      "official_website",
      "support_email",
      "support_phone",
      "whatsapp_support_number",
      "global_announcement",
      "global_announcement_enabled",
      "maintenance_mode",
      "maintenance_message",
    ] as const;

    const patch: Record<string, unknown> = { updated_by: ctx.userId };
    const changedKeys: string[] = [];

    for (const key of allowedKeys) {
      if (key in body) {
        if (
          key === "global_announcement_enabled" ||
          key === "maintenance_mode"
        ) {
          patch[key] = Boolean(body[key]);
        } else if (body[key] === null) {
          patch[key] = null;
        } else if (typeof body[key] === "string") {
          patch[key] = body[key].trim().slice(0, 500);
        }
        changedKeys.push(key);
      }
    }

    const { data, error } = await ctx.admin
      .from("platform_settings")
      .update(patch)
      .eq("id", "default")
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: "Failed to save platform settings" },
        { status: 500 },
      );
    }

    await logAdminAction({
      adminUserId: ctx.userId,
      adminEmail: ctx.email,
      action: "platform_settings.updated",
      targetType: "platform_settings",
      targetId: "default",
      metadata: { changedKeys },
    });

    return NextResponse.json({ settings: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
