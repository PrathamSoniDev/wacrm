import { NextResponse } from "next/server";
import { logAdminAction, requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { admin } = await requirePlatformAdmin();
    const { id } = await context.params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
    }

    const { data: account, error } = await admin
      .from("accounts")
      .select(
        "id, name, owner_user_id, default_currency, status, suspended_at, suspension_reason, created_at, updated_at",
      )
      .eq("id", id)
      .maybeSingle();

    if (error || !account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const [
      membersRes,
      waRes,
      contactsCount,
      conversationsCount,
      broadcastsCount,
      automationsCount,
      flowsCount,
      dealsCount,
    ] = await Promise.all([
      admin
        .from("profiles")
        .select("user_id, full_name, email, account_role, is_suspended, created_at")
        .eq("account_id", id)
        .order("created_at", { ascending: true }),
      admin
        .from("whatsapp_config")
        .select(
          "id, phone_number_id, waba_id, status, connected_at, registered_at, subscribed_apps_at, last_registration_error, last_webhook_at, last_webhook_error",
        )
        .eq("account_id", id)
        .maybeSingle(),
      admin
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("account_id", id),
      admin
        .from("conversations")
        .select("id", { count: "exact", head: true })
        .eq("account_id", id),
      admin
        .from("broadcasts")
        .select("id", { count: "exact", head: true })
        .eq("account_id", id),
      admin
        .from("automations")
        .select("id", { count: "exact", head: true })
        .eq("account_id", id),
      admin
        .from("flows")
        .select("id", { count: "exact", head: true })
        .eq("account_id", id),
      admin
        .from("deals")
        .select("id", { count: "exact", head: true })
        .eq("account_id", id),
    ]);

    return NextResponse.json({
      account,
      members: membersRes.data ?? [],
      whatsapp: waRes.data ?? null,
      usage: {
        contacts: contactsCount.count ?? 0,
        conversations: conversationsCount.count ?? 0,
        broadcasts: broadcastsCount.count ?? 0,
        automations: (automationsCount.count ?? 0) + (flowsCount.count ?? 0),
        deals: dealsCount.count ?? 0,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requirePlatformAdmin("super_admin");
    const limit = checkRateLimit(
      `platformAdmin:account:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { id } = await context.params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
      reason?: unknown;
    } | null;

    if (body?.status !== "active" && body?.status !== "suspended") {
      return NextResponse.json(
        { error: "status must be 'active' or 'suspended'" },
        { status: 400 },
      );
    }

    const { data: existing } = await ctx.admin
      .from("accounts")
      .select("id, name, status")
      .eq("id", id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const nextStatus = body.status;
    const reason =
      typeof body.reason === "string" && body.reason.trim()
        ? body.reason.trim().slice(0, 300)
        : null;

    const patch =
      nextStatus === "suspended"
        ? {
            status: "suspended",
            suspended_at: new Date().toISOString(),
            suspension_reason: reason,
          }
        : {
            status: "active",
            suspended_at: null,
            suspension_reason: null,
          };

    const { data: updated, error } = await ctx.admin
      .from("accounts")
      .update(patch)
      .eq("id", id)
      .select("id, name, status, suspended_at, suspension_reason")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: "Failed to update account status" },
        { status: 500 },
      );
    }

    await logAdminAction({
      adminUserId: ctx.userId,
      adminEmail: ctx.email,
      action:
        nextStatus === "suspended" ? "account.suspended" : "account.activated",
      targetType: "account",
      targetId: id,
      metadata: {
        accountName: existing.name,
        previousStatus: existing.status,
        nextStatus,
        reason,
      },
    });

    return NextResponse.json({ account: updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}
