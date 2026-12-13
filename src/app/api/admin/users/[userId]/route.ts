import { NextResponse } from "next/server";
import { logAdminAction, requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const ctx = await requirePlatformAdmin("super_admin");
    const limit = checkRateLimit(
      `platformAdmin:user:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { userId } = await context.params;
    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      reason?: unknown;
      platformRole?: unknown;
    } | null;

    const { data: targetProfile } = await ctx.admin
      .from("profiles")
      .select("user_id, email, full_name, is_suspended")
      .eq("user_id", userId)
      .maybeSingle();

    if (!targetProfile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const action = body?.action;

    if (action === "suspend" || action === "reactivate") {
      if (action === "suspend" && userId === ctx.userId) {
        return NextResponse.json(
          { error: "You cannot suspend your own account" },
          { status: 400 },
        );
      }

      const reason =
        typeof body?.reason === "string" && body.reason.trim()
          ? body.reason.trim().slice(0, 300)
          : null;

      const patch =
        action === "suspend"
          ? {
              is_suspended: true,
              suspended_at: new Date().toISOString(),
              suspension_reason: reason,
            }
          : {
              is_suspended: false,
              suspended_at: null,
              suspension_reason: null,
            };

      const { error } = await ctx.admin
        .from("profiles")
        .update(patch)
        .eq("user_id", userId);

      if (error) {
        return NextResponse.json(
          { error: "Failed to update user status" },
          { status: 500 },
        );
      }

      await logAdminAction({
        adminUserId: ctx.userId,
        adminEmail: ctx.email,
        action: action === "suspend" ? "user.suspended" : "user.reactivated",
        targetType: "user",
        targetId: userId,
        metadata: {
          targetEmail: targetProfile.email,
          reason,
        },
      });

      return NextResponse.json({ ok: true, is_suspended: action === "suspend" });
    }

    if (action === "set_platform_role") {
      const nextRole = body?.platformRole;
      if (
        nextRole !== null &&
        nextRole !== "super_admin" &&
        nextRole !== "support_admin"
      ) {
        return NextResponse.json(
          { error: "platformRole must be 'super_admin', 'support_admin', or null" },
          { status: 400 },
        );
      }

      // Guard against revoking the last active super_admin
      if (nextRole !== "super_admin") {
        const { data: activeSupers } = await ctx.admin
          .from("platform_admins")
          .select("user_id")
          .eq("role", "super_admin")
          .eq("is_active", true);

        const remaining = (activeSupers ?? []).filter(
          (row) => row.user_id !== userId,
        );
        if (remaining.length === 0) {
          return NextResponse.json(
            { error: "Cannot remove the last active Super Admin" },
            { status: 400 },
          );
        }
      }

      if (nextRole === null) {
        const { error } = await ctx.admin
          .from("platform_admins")
          .update({ is_active: false })
          .eq("user_id", userId);
        if (error) {
          return NextResponse.json(
            { error: "Failed to revoke platform admin role" },
            { status: 500 },
          );
        }
      } else {
        const { error } = await ctx.admin.from("platform_admins").upsert(
          {
            user_id: userId,
            role: nextRole,
            is_active: true,
            granted_by: ctx.userId,
          },
          { onConflict: "user_id" },
        );
        if (error) {
          return NextResponse.json(
            { error: "Failed to update platform admin role" },
            { status: 500 },
          );
        }
      }

      await logAdminAction({
        adminUserId: ctx.userId,
        adminEmail: ctx.email,
        action: "user.platform_role_changed",
        targetType: "user",
        targetId: userId,
        metadata: {
          targetEmail: targetProfile.email,
          nextRole,
        },
      });

      return NextResponse.json({ ok: true, platform_role: nextRole });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
