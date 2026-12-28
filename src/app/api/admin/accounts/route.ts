import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";

export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin();
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
    const status = url.searchParams.get("status") ?? "all";

    let query = admin
      .from("accounts")
      .select(
        "id, name, owner_user_id, default_currency, status, suspended_at, suspension_reason, subscription_plan, subscription_status, subscription_amount_inr, subscription_ends_at, razorpay_payment_id, created_at, updated_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);

    if (status === "active" || status === "suspended") {
      query = query.eq("status", status);
    }

    let { data: accounts, error } = await query;
    if (error) {
      // Fallback safely if migration 062 has not yet been applied remotely.
      let fallback = admin
        .from("accounts")
        .select(
          "id, name, owner_user_id, default_currency, status, suspended_at, suspension_reason, created_at, updated_at",
        )
        .order("created_at", { ascending: false })
        .limit(200);
      if (status === "active" || status === "suspended") {
        fallback = fallback.eq("status", status);
      }
      const fallbackRes = await fallback;
      accounts = fallbackRes.data as typeof accounts;
      error = fallbackRes.error;
    }
    if (error) {
      console.error("[GET /api/admin/accounts] error:", error);
      return NextResponse.json(
        { error: "Failed to load accounts" },
        { status: 500 },
      );
    }

    const accountRows = accounts ?? [];
    const accountIds = accountRows.map((a) => a.id as string);

    if (accountIds.length === 0) {
      return NextResponse.json({ accounts: [] });
    }

    const [profilesRes, waRes, contactsRes, convsRes] = await Promise.all([
      admin
        .from("profiles")
        .select("user_id, full_name, email, account_id, account_role")
        .in("account_id", accountIds),
      admin
        .from("whatsapp_config")
        .select("account_id, phone_number_id, status, connected_at, last_webhook_at")
        .in("account_id", accountIds),
      admin.from("contacts").select("account_id").in("account_id", accountIds),
      admin
        .from("conversations")
        .select("account_id, updated_at")
        .in("account_id", accountIds),
    ]);

    const membersByAccount = new Map<
      string,
      Array<{ user_id: string; full_name: string; email: string; account_role: string }>
    >();
    const ownerByAccount = new Map<
      string,
      { full_name: string; email: string }
    >();
    for (const p of profilesRes.data ?? []) {
      const aid = p.account_id as string;
      const list = membersByAccount.get(aid) ?? [];
      list.push({
        user_id: p.user_id as string,
        full_name: (p.full_name as string) ?? "",
        email: (p.email as string) ?? "",
        account_role: (p.account_role as string) ?? "viewer",
      });
      membersByAccount.set(aid, list);
      if (p.account_role === "owner") {
        ownerByAccount.set(aid, {
          full_name: (p.full_name as string) ?? "",
          email: (p.email as string) ?? "",
        });
      }
    }

    const waByAccount = new Map<
      string,
      {
        phone_number_id: string;
        status: string;
        connected_at: string | null;
        last_webhook_at: string | null;
      }
    >();
    for (const w of waRes.data ?? []) {
      waByAccount.set(w.account_id as string, {
        phone_number_id: w.phone_number_id as string,
        status: (w.status as string) ?? "disconnected",
        connected_at: (w.connected_at as string | null) ?? null,
        last_webhook_at: (w.last_webhook_at as string | null) ?? null,
      });
    }

    const contactCount = new Map<string, number>();
    for (const c of contactsRes.data ?? []) {
      const aid = c.account_id as string;
      contactCount.set(aid, (contactCount.get(aid) ?? 0) + 1);
    }

    const convCount = new Map<string, number>();
    const lastActivity = new Map<string, string>();
    for (const cv of convsRes.data ?? []) {
      const aid = cv.account_id as string;
      convCount.set(aid, (convCount.get(aid) ?? 0) + 1);
      const prev = lastActivity.get(aid);
      const curr = cv.updated_at as string;
      if (!prev || curr > prev) lastActivity.set(aid, curr);
    }

    let enriched = accountRows.map((a) => {
      const id = a.id as string;
      const owner = ownerByAccount.get(id) ?? null;
      const members = membersByAccount.get(id) ?? [];
      const wa = waByAccount.get(id) ?? null;
      return {
        id,
        name: a.name as string,
        owner_user_id: a.owner_user_id as string,
        owner_name: owner?.full_name ?? null,
        owner_email: owner?.email ?? null,
        default_currency: (a.default_currency as string) ?? "USD",
        status: (a.status as string) ?? "active",
        suspended_at: (a.suspended_at as string | null) ?? null,
        suspension_reason: (a.suspension_reason as string | null) ?? null,
        subscription_plan: (a.subscription_plan as string | null) ?? "starter",
        subscription_status: (a.subscription_status as string | null) ?? "active",
        subscription_amount_inr:
          typeof a.subscription_amount_inr === "number"
            ? a.subscription_amount_inr
            : a.subscription_plan === "trial"
              ? 0
              : a.subscription_plan === "pro"
                ? 899
                : 499,
        subscription_ends_at: (a.subscription_ends_at as string | null) ?? null,
        razorpay_payment_id: (a.razorpay_payment_id as string | null) ?? null,
        created_at: a.created_at as string,
        member_count: members.length,
        contact_count: contactCount.get(id) ?? 0,
        conversation_count: convCount.get(id) ?? 0,
        whatsapp_status: wa?.status ?? "not_configured",
        whatsapp_phone_number_id: wa?.phone_number_id ?? null,
        last_activity_at: lastActivity.get(id) ?? (a.updated_at as string),
      };
    });

    if (q) {
      enriched = enriched.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          (item.owner_email?.toLowerCase().includes(q) ?? false) ||
          (item.owner_name?.toLowerCase().includes(q) ?? false),
      );
    }

    return NextResponse.json({ accounts: enriched });
  } catch (err) {
    return toErrorResponse(err);
  }
}
