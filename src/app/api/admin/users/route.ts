import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";

export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin();
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";

    const [profilesRes, accountsRes, adminsRes] = await Promise.all([
      admin
        .from("profiles")
        .select(
          "id, user_id, full_name, email, avatar_url, account_id, account_role, is_suspended, suspended_at, suspension_reason, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(300),
      admin.from("accounts").select("id, name, status"),
      admin
        .from("platform_admins")
        .select("user_id, role, is_active"),
    ]);

    if (profilesRes.error) {
      return NextResponse.json(
        { error: "Failed to load users" },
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

    const adminMap = new Map<string, { role: string; is_active: boolean }>();
    for (const pa of adminsRes.data ?? []) {
      if (pa.is_active) {
        adminMap.set(pa.user_id as string, {
          role: pa.role as string,
          is_active: Boolean(pa.is_active),
        });
      }
    }

    let users = (profilesRes.data ?? []).map((p) => {
      const account = p.account_id
        ? accountMap.get(p.account_id as string)
        : undefined;
      const platformAdmin = adminMap.get(p.user_id as string);
      return {
        id: p.id as string,
        user_id: p.user_id as string,
        full_name: (p.full_name as string) ?? "",
        email: (p.email as string) ?? "",
        account_id: (p.account_id as string | null) ?? null,
        account_name: account?.name ?? null,
        account_status: account?.status ?? "active",
        account_role: (p.account_role as string | null) ?? null,
        is_suspended: Boolean(p.is_suspended),
        suspended_at: (p.suspended_at as string | null) ?? null,
        suspension_reason: (p.suspension_reason as string | null) ?? null,
        platform_role: platformAdmin?.role ?? null,
        created_at: p.created_at as string,
      };
    });

    if (q) {
      users = users.filter(
        (u) =>
          u.full_name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.user_id.toLowerCase().includes(q) ||
          (u.account_name?.toLowerCase().includes(q) ?? false),
      );
    }

    return NextResponse.json({ users });
  } catch (err) {
    return toErrorResponse(err);
  }
}
