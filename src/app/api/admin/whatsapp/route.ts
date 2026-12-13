import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";

export async function GET() {
  try {
    const { admin } = await requirePlatformAdmin();

    // Explicitly select non-secret operational fields only — NEVER access_token or verify_token.
    const [configsRes, accountsRes, convsRes] = await Promise.all([
      admin
        .from("whatsapp_config")
        .select(
          "id, account_id, phone_number_id, waba_id, status, connected_at, registered_at, subscribed_apps_at, last_registration_error, last_webhook_at, last_webhook_error, updated_at",
        )
        .order("updated_at", { ascending: false })
        .limit(250),
      admin.from("accounts").select("id, name, status"),
      admin
        .from("conversations")
        .select("account_id, last_message_at")
        .not("last_message_at", "is", null)
        .order("last_message_at", { ascending: false })
        .limit(2000),
    ]);

    if (configsRes.error) {
      return NextResponse.json(
        { error: "Failed to load WhatsApp integrations" },
        { status: 500 },
      );
    }

    const accountMap = new Map<string, { name: string; status: string }>();
    for (const a of accountsRes.data ?? []) {
      accountMap.set(a.id as string, {
        name: a.name as string,
        status: (a.status as string) ?? "active",
      });
    }

    const lastMessageByAccount = new Map<string, string>();
    for (const c of convsRes.data ?? []) {
      const aid = c.account_id as string;
      const ts = c.last_message_at as string;
      const prev = lastMessageByAccount.get(aid);
      if (!prev || ts > prev) lastMessageByAccount.set(aid, ts);
    }

    const integrations = (configsRes.data ?? []).map((row) => {
      const aid = row.account_id as string;
      const acct = accountMap.get(aid);
      return {
        id: row.id as string,
        account_id: aid,
        account_name: acct?.name ?? "Unknown workspace",
        account_status: acct?.status ?? "active",
        phone_number_id: row.phone_number_id as string,
        waba_id: (row.waba_id as string | null) ?? null,
        status: row.status as string,
        connected_at: (row.connected_at as string | null) ?? null,
        registered_at: (row.registered_at as string | null) ?? null,
        subscribed_apps_at: (row.subscribed_apps_at as string | null) ?? null,
        last_registration_error:
          (row.last_registration_error as string | null) ?? null,
        last_webhook_at: (row.last_webhook_at as string | null) ?? null,
        last_webhook_error: (row.last_webhook_error as string | null) ?? null,
        last_message_at: lastMessageByAccount.get(aid) ?? null,
        updated_at: row.updated_at as string,
      };
    });

    return NextResponse.json({ integrations });
  } catch (err) {
    return toErrorResponse(err);
  }
}
