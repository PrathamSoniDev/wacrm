import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { loadBallxAnalytics } from "@/lib/admin/ballx-analytics";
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
      dealsRes,
      subsRes,
      waMethodsRes,
      ballxSummary,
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
        .select("created_at, sender_type, ai_generated")
        .gte("created_at", thirtyDaysAgo.toISOString())
        .order("created_at", { ascending: true })
        .limit(20000),
      admin
        .from("conversations")
        .select("account_id, updated_at")
        .gte("updated_at", thirtyDaysAgo.toISOString())
        .limit(10000),
      admin
        .from("deals")
        .select("status, value")
        .limit(20000),
      admin
        .from("subscription_orders")
        .select("amount_inr, status")
        .eq("status", "paid")
        .limit(5000),
      admin
        .from("whatsapp_config")
        .select("status, connection_method, coexistence_enabled")
        .limit(5000),
      loadBallxAnalytics(admin, 30),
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
    let aiGeneratedReplies30d = 0;
    for (const row of recentMessagesRes.data ?? []) {
      const key = dayKey(row.created_at as string);
      const bucket = msgBuckets.get(key);
      if (bucket) {
        bucket.total += 1;
        if (row.sender_type === "customer") bucket.inbound += 1;
        else bucket.outbound += 1;
      }
      if ((row as { ai_generated?: boolean }).ai_generated === true) {
        aiGeneratedReplies30d += 1;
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

    const dealRows = (dealsRes.data ?? []) as Array<{ status?: string; value?: number | null }>;
    const wonDeals = dealRows.filter((d) => d.status === "won");
    const wonDealsValue = wonDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0);

    const paidSubs = (subsRes.data ?? []) as Array<{ amount_inr?: number | null }>;
    const subscriptionRevenueInr = paidSubs.reduce(
      (sum, s) => sum + (Number(s.amount_inr) || 0),
      0,
    );

    const waRows = (waMethodsRes.data ?? []) as Array<{
      status?: string | null;
      connection_method?: string | null;
      coexistence_enabled?: boolean | null;
    }>;
    const embeddedSignupConnected = waRows.filter(
      (w) => w.status === "connected" && w.connection_method === "embedded_signup",
    ).length;
    const coexistenceConnected = waRows.filter(
      (w) => w.status === "connected" && w.coexistence_enabled === true,
    ).length;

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
      platformBreakdown: {
        directWorkspaces: Math.max(0, totalAccounts - ballxSummary.totalMerchants),
        ballxWorkspaces: ballxSummary.totalMerchants,
        embeddedSignupConnected,
        coexistenceConnected,
        aiGeneratedReplies30d,
        totalDeals: dealRows.length,
        wonDealsCount: wonDeals.length,
        wonDealsValue,
        paidSubscriptionsCount: paidSubs.length,
        subscriptionRevenueInr,
      },
      ballxSummary: {
        migrationPending: ballxSummary.migrationPending,
        totalMerchants: ballxSummary.totalMerchants,
        activeMerchants: ballxSummary.activeMerchants,
        connectedWhatsapp: ballxSummary.connectedWhatsapp,
        coexistenceEnabled: ballxSummary.coexistenceEnabled,
        aiRepliesUsed: ballxSummary.totalAiRepliesUsed,
        aiRepliesLimit: ballxSummary.totalAiLimit,
        aiUtilizationPct: ballxSummary.aiUtilizationPct,
        estimatedGrossBrl: ballxSummary.estimatedGrossBrl,
        sellTechShare35Brl: ballxSummary.sellTechShare35Brl,
        ballxShare65Brl: ballxSummary.ballxShare65Brl,
        webhookSuccessRatePct: ballxSummary.webhookSuccessRatePct,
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
