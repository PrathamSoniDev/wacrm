import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { loadBallxAnalytics } from "@/lib/admin/ballx-analytics";
import { toErrorResponse } from "@/lib/auth/account";

export async function GET(request: Request) {
  try {
    const { admin } = await requirePlatformAdmin();
    const url = new URL(request.url);
    const rangeParam = url.searchParams.get("range") ?? "30";
    const format = url.searchParams.get("format");
    const days = Math.min(365, Math.max(1, Number.parseInt(rangeParam, 10) || 30));

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const sinceIso = since.toISOString();

    const [
      messagesRes,
      broadcastsRes,
      automationLogsRes,
      flowRunsRes,
      aiUsageRes,
      webhookEndpointsRes,
      apiKeysRes,
      waErrorsRes,
      waOnboardingRes,
      contactsNewRes,
      conversationsRes,
      dealsRes,
      ballx,
    ] = await Promise.all([
      admin
        .from("messages")
        .select("created_at, sender_type, status, ai_generated")
        .gte("created_at", sinceIso)
        .limit(50000),
      admin
        .from("broadcasts")
        .select("status, total_recipients, sent_count, delivered_count, read_count, failed_count, created_at")
        .gte("created_at", sinceIso)
        .limit(5000),
      admin
        .from("automation_logs")
        .select("status, created_at")
        .gte("created_at", sinceIso)
        .limit(20000),
      admin
        .from("flow_runs")
        .select("status, started_at")
        .gte("started_at", sinceIso)
        .limit(20000),
      admin
        .from("ai_usage_log")
        .select("mode, provider, total_tokens, created_at")
        .gte("created_at", sinceIso)
        .limit(20000),
      admin
        .from("webhook_endpoints")
        .select("id, account_id, url, is_active, failure_count, last_delivery_at")
        .gt("failure_count", 0)
        .order("failure_count", { ascending: false })
        .limit(100),
      admin
        .from("api_keys")
        .select("id, last_used_at, revoked_at")
        .is("revoked_at", null)
        .limit(2000),
      admin
        .from("whatsapp_config")
        .select("id, account_id, phone_number_id, last_registration_error, last_webhook_error")
        .or("last_registration_error.not.is.null,last_webhook_error.not.is.null")
        .limit(100),
      admin
        .from("whatsapp_config")
        .select("status, connection_method, coexistence_enabled")
        .limit(5000),
      admin
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .gte("created_at", sinceIso),
      admin
        .from("conversations")
        .select("status, created_at")
        .limit(20000),
      admin
        .from("deals")
        .select("status, value, created_at")
        .limit(20000),
      loadBallxAnalytics(admin, days),
    ]);

    const dailyMap = new Map<
      string,
      { date: string; inbound: number; outbound: number; failed: number }
    >();
    const monthlyMap = new Map<
      string,
      { month: string; inbound: number; outbound: number }
    >();

    let inboundMessages = 0;
    let outboundMessages = 0;
    let failedMessages = 0;
    let aiRepliesCount = 0;

    for (const m of messagesRes.data ?? []) {
      const created = m.created_at as string;
      const dKey = created.slice(0, 10);
      const mKey = created.slice(0, 7);
      const dBucket = dailyMap.get(dKey) ?? {
        date: dKey,
        inbound: 0,
        outbound: 0,
        failed: 0,
      };
      const mBucket = monthlyMap.get(mKey) ?? {
        month: mKey,
        inbound: 0,
        outbound: 0,
      };

      if (m.sender_type === "customer") {
        dBucket.inbound += 1;
        mBucket.inbound += 1;
        inboundMessages += 1;
      } else {
        dBucket.outbound += 1;
        mBucket.outbound += 1;
        outboundMessages += 1;
      }
      if (m.status === "failed") {
        dBucket.failed += 1;
        failedMessages += 1;
      }
      if ((m as { ai_generated?: boolean }).ai_generated === true) {
        aiRepliesCount += 1;
      }

      dailyMap.set(dKey, dBucket);
      monthlyMap.set(mKey, mBucket);
    }

    const dailyVolume = [...dailyMap.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const monthlyVolume = [...monthlyMap.values()].sort((a, b) =>
      a.month.localeCompare(b.month),
    );

    const broadcasts = broadcastsRes.data ?? [];
    const broadcastStats = {
      total: broadcasts.length,
      sentMessages: broadcasts.reduce((s, b) => s + ((b.sent_count as number) ?? 0), 0),
      deliveredMessages: broadcasts.reduce(
        (s, b) => s + ((b.delivered_count as number) ?? 0),
        0,
      ),
      readMessages: broadcasts.reduce((s, b) => s + ((b.read_count as number) ?? 0), 0),
      failedMessages: broadcasts.reduce(
        (s, b) => s + ((b.failed_count as number) ?? 0),
        0,
      ),
    };

    const autoLogs = automationLogsRes.data ?? [];
    const flows = flowRunsRes.data ?? [];
    const executionStats = {
      automationTotal: autoLogs.length,
      automationSuccess: autoLogs.filter((l) => l.status === "success").length,
      automationFailed: autoLogs.filter((l) => l.status === "failed").length,
      flowTotal: flows.length,
      flowCompleted: flows.filter((f) => f.status === "completed").length,
      flowFailed: flows.filter((f) => f.status === "failed").length,
    };

    const aiRows = aiUsageRes.data ?? [];
    const aiStats = {
      calls: aiRows.length,
      totalTokens: aiRows.reduce((s, r) => s + ((r.total_tokens as number) ?? 0), 0),
      autoReplyCalls: aiRows.filter((r) => r.mode === "auto_reply").length,
      draftCalls: aiRows.filter((r) => r.mode === "draft").length,
    };

    const providerMap = new Map<string, { provider: string; calls: number; totalTokens: number }>();
    for (const r of aiRows) {
      const provider = (r.provider as string) || "unknown";
      const bucket = providerMap.get(provider) ?? { provider, calls: 0, totalTokens: 0 };
      bucket.calls += 1;
      bucket.totalTokens += (r.total_tokens as number) ?? 0;
      providerMap.set(provider, bucket);
    }

    const totalMessages = inboundMessages + outboundMessages;
    const failureRatePct =
      outboundMessages > 0
        ? Math.round((failedMessages / outboundMessages) * 1000) / 10
        : 0;
    const broadcastDeliveryRatePct =
      broadcastStats.sentMessages > 0
        ? Math.round((broadcastStats.deliveredMessages / broadcastStats.sentMessages) * 1000) / 10
        : 0;
    const broadcastReadRatePct =
      broadcastStats.deliveredMessages > 0
        ? Math.round((broadcastStats.readMessages / broadcastStats.deliveredMessages) * 1000) / 10
        : 0;
    const automationSuccessRatePct =
      executionStats.automationTotal > 0
        ? Math.round((executionStats.automationSuccess / executionStats.automationTotal) * 1000) / 10
        : 100;
    const flowSuccessRatePct =
      executionStats.flowTotal > 0
        ? Math.round((executionStats.flowCompleted / executionStats.flowTotal) * 1000) / 10
        : 100;

    const convRows = (conversationsRes.data ?? []) as Array<{ status?: string; created_at?: string }>;
    const dealRows = (dealsRes.data ?? []) as Array<{ status?: string; value?: number | null; created_at?: string }>;
    const wonDeals = dealRows.filter((d) => d.status === "won");

    const waRows = (waOnboardingRes.data ?? []) as Array<{
      status?: string | null;
      connection_method?: string | null;
      coexistence_enabled?: boolean | null;
    }>;

    const apiStats = {
      activeKeys: (apiKeysRes.data ?? []).length,
      usedInWindow: (apiKeysRes.data ?? []).filter(
        (k) => k.last_used_at && (k.last_used_at as string) >= sinceIso,
      ).length,
    };

    if (format === "csv") {
      const lines = [
        "date,inbound,outbound,failed",
        ...dailyVolume.map(
          (row) => `${row.date},${row.inbound},${row.outbound},${row.failed}`,
        ),
      ];
      return new NextResponse(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="watbot-analytics-${days}d.csv"`,
        },
      });
    }

    return NextResponse.json({
      rangeDays: days,
      dailyVolume,
      monthlyVolume,
      broadcastStats,
      executionStats,
      aiStats,
      aiProviderBreakdown: [...providerMap.values()].sort((a, b) => b.calls - a.calls),
      deliveryMetrics: {
        totalMessages,
        inboundMessages,
        outboundMessages,
        failedMessages,
        failureRatePct,
        aiRepliesCount,
        broadcastDeliveryRatePct,
        broadcastReadRatePct,
        automationSuccessRatePct,
        flowSuccessRatePct,
      },
      crmMetrics: {
        newContacts: contactsNewRes.count ?? 0,
        newConversations: convRows.filter((c) => c.created_at && c.created_at >= sinceIso).length,
        openConversations: convRows.filter((c) => c.status === "open").length,
        closedConversations: convRows.filter((c) => c.status === "closed").length,
        newDeals: dealRows.filter((d) => d.created_at && d.created_at >= sinceIso).length,
        wonDeals: wonDeals.length,
        wonDealsValue: wonDeals.reduce((s, d) => s + (Number(d.value) || 0), 0),
      },
      whatsappOnboarding: {
        totalConfigs: waRows.length,
        connected: waRows.filter((w) => w.status === "connected").length,
        embeddedSignup: waRows.filter((w) => w.connection_method === "embedded_signup").length,
        manual: waRows.filter((w) => (w.connection_method ?? "manual") === "manual").length,
        coexistence: waRows.filter((w) => w.coexistence_enabled === true).length,
      },
      ballx,
      apiStats,
      failedWebhookEndpoints: webhookEndpointsRes.data ?? [],
      whatsappConfigErrors: waErrorsRes.data ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
