import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { toErrorResponse } from "@/lib/auth/account";

function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

export async function GET() {
  try {
    const { admin } = await requirePlatformAdmin();

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixMonthsAgo = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1),
    );

    const [
      totalAccountsRes,
      activeAccountsRes,
      suspendedAccountsRes,
      totalUsersRes,
      connectedWaRes,
      totalContactsRes,
      totalConversationsRes,
      totalMessagesRes,
      totalBroadcastsRes,
      totalAutomationsRes,
      totalFlowsRes,
      recentAccountsRes,
      recentMessagesRes,
      monthlyConvRes,
    ] = await Promise.all([
      admin.from("accounts").select("id", { count: "exact", head: true }),
      admin
        .from("accounts")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      admin
        .from("accounts")
        .select("id", { count: "exact", head: true })
        .eq("status", "suspended"),
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin
        .from("whatsapp_config")
        .select("id", { count: "exact", head: true })
        .eq("status", "connected"),
      admin.from("contacts").select("id", { count: "exact", head: true }),
      admin.from("conversations").select("id", { count: "exact", head: true }),
      admin.from("messages").select("id", { count: "exact", head: true }),
      admin.from("broadcasts").select("id", { count: "exact", head: true }),
      admin.from("automations").select("id", { count: "exact", head: true }),
      admin.from("flows").select("id", { count: "exact", head: true }),
      admin
        .from("accounts")
        .select("created_at, status")
        .gte("created_at", sixMonthsAgo.toISOString())
        .order("created_at", { ascending: true })
        .limit(5000),
      admin
        .from("messages")
        .select("created_at, sender_type")
        .gte("created_at", thirtyDaysAgo.toISOString())
        .order("created_at", { ascending: true })
        .limit(20000),
      admin
        .from("conversations")
        .select("account_id, updated_at")
        .gte("updated_at", thirtyDaysAgo.toISOString())
        .limit(10000),
    ]);

    const monthlyActiveAccountIds = new Set<string>();
    for (const row of monthlyConvRes.data ?? []) {
      if (row.account_id) monthlyActiveAccountIds.add(row.account_id as string);
    }

    // Build 6-month registration trend
    const regBuckets = new Map<string, { month: string; registrations: number }>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      regBuckets.set(key, { month: key, registrations: 0 });
    }
    for (const row of recentAccountsRes.data ?? []) {
      const key = monthKey(row.created_at as string);
      const bucket = regBuckets.get(key);
      if (bucket) bucket.registrations += 1;
    }

    // Build 30-day message volume trend (daily)
    const msgBuckets = new Map<
      string,
      { date: string; inbound: number; outbound: number; total: number }
    >();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      msgBuckets.set(key, { date: key, inbound: 0, outbound: 0, total: 0 });
    }
    for (const row of recentMessagesRes.data ?? []) {
      const key = dayKey(row.created_at as string);
      const bucket = msgBuckets.get(key);
      if (bucket) {
        bucket.total += 1;
        if (row.sender_type === "customer") bucket.inbound += 1;
        else bucket.outbound += 1;
      }
    }

    // Recent platform activity logs (top 10)
    const { data: recentLogs } = await admin
      .from("platform_activity_logs")
      .select("id, admin_email, action, target_type, target_id, created_at")
      .order("created_at", { ascending: false })
      .limit(10);

    const totalAccounts = totalAccountsRes.count ?? 0;
    const activeAccounts = activeAccountsRes.count ?? 0;
    const suspendedAccounts = suspendedAccountsRes.count ?? 0;

    return NextResponse.json({
      metrics: {
        totalAccounts,
        activeAccounts,
        suspendedAccounts,
        totalUsers: totalUsersRes.count ?? 0,
        connectedWhatsappAccounts: connectedWaRes.count ?? 0,
        totalContacts: totalContactsRes.count ?? 0,
        totalConversations: totalConversationsRes.count ?? 0,
        totalMessages: totalMessagesRes.count ?? 0,
        totalBroadcasts: totalBroadcastsRes.count ?? 0,
        totalAutomations:
          (totalAutomationsRes.count ?? 0) + (totalFlowsRes.count ?? 0),
        monthlyActiveAccounts: monthlyActiveAccountIds.size,
        messagesLast30Days: (recentMessagesRes.data ?? []).length,
      },
      charts: {
        registrationTrend: [...regBuckets.values()],
        messageVolume: [...msgBuckets.values()],
        accountStatusBreakdown: [
          { name: "Active", value: activeAccounts },
          { name: "Suspended", value: suspendedAccounts },
        ],
      },
      recentActivity: recentLogs ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
