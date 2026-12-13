import type { SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_REPORT_TIMEZONE = "Asia/Kolkata";

export interface MonthlyPeriod {
  reportMonth: string; // YYYY-MM
  monthLabel: string; // e.g. "November 2026"
  periodStart: Date;
  periodEnd: Date;
  timeZone: string;
}

export interface MonthlyReportMetrics {
  accountId: string;
  accountName: string;
  currency: string;
  reportMonth: string;
  monthLabel: string;
  timeZone: string;
  periodStartIso: string;
  periodEndIso: string;
  whatsappConnected: boolean;
  communication: {
    messagesReceived: number;
    messagesSent: number;
    messagesFailed: number;
    messagesDelivered: number;
    totalConversations: number;
    newConversations: number;
  };
  customers: {
    totalContacts: number;
    newContacts: number;
    totalTags: number;
  };
  sales: {
    dealsCreated: number;
    dealsWon: number;
    dealsLost: number;
    dealsWonValue: number;
    openDealsCount: number;
    openPipelineValue: number;
  };
  broadcasts: {
    totalCampaigns: number;
    messagesSent: number;
    messagesDelivered: number;
    messagesRead: number;
    messagesFailed: number;
  };
  automations: {
    totalExecutions: number;
    successfulExecutions: number;
    failedExecutions: number;
    flowRunsTotal: number;
    flowRunsFailed: number;
  };
  ai: {
    aiRepliesSent: number;
    aiCallsCount: number;
    aiTotalTokens: number;
    knowledgeDocumentsCount: number;
  };
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz || typeof tz !== "string") return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function resolveReportTimeZone(tz: string | null | undefined): string {
  return isValidTimeZone(tz) ? tz : DEFAULT_REPORT_TIMEZONE;
}

/**
 * Extracts local calendar parts for a UTC Date in an IANA time zone.
 */
function getZonedParts(
  date: Date,
  timeZone: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/**
 * Converts a local wall-clock `(year, month, day, 00:00:00)` in `timeZone`
 * into the corresponding UTC Date.
 */
function zonedMidnightToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  const approx = Date.UTC(year, month - 1, day, 0, 0, 0);
  // Two-pass fixed-point adjustment handles DST transitions cleanly.
  let guess = new Date(approx);
  for (let i = 0; i < 2; i++) {
    const p = getZonedParts(guess, timeZone);
    const zonedAsUtc = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    const offsetMs = zonedAsUtc - guess.getTime();
    guess = new Date(approx - offsetMs);
  }
  return guess;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Computes `[periodStart, periodEnd)` for the previous calendar month relative
 * to `now` in `timeZone` (or for an explicit `overrideMonth` like `"2026-11"`).
 */
export function getPreviousCalendarMonthRange(
  now: Date = new Date(),
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
  overrideMonth?: string,
): MonthlyPeriod {
  const tz = resolveReportTimeZone(timeZone);

  let targetYear: number;
  let targetMonth: number;

  if (overrideMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(overrideMonth)) {
    const [y, m] = overrideMonth.split("-").map((n) => Number.parseInt(n, 10));
    targetYear = y;
    targetMonth = m;
  } else {
    const local = getZonedParts(now, tz);
    if (local.month === 1) {
      targetYear = local.year - 1;
      targetMonth = 12;
    } else {
      targetYear = local.year;
      targetMonth = local.month - 1;
    }
  }

  const nextYear = targetMonth === 12 ? targetYear + 1 : targetYear;
  const nextMonth = targetMonth === 12 ? 1 : targetMonth + 1;

  const periodStart = zonedMidnightToUtc(targetYear, targetMonth, 1, tz);
  const periodEnd = zonedMidnightToUtc(nextYear, nextMonth, 1, tz);
  const reportMonth = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
  const monthLabel = `${MONTH_NAMES[targetMonth - 1]} ${targetYear}`;

  return {
    reportMonth,
    monthLabel,
    periodStart,
    periodEnd,
    timeZone: tz,
  };
}

/**
 * Returns true on the 1st of the recipient's local month at or after 09:00 AM.
 */
export function isLocalMonthlySendWindow(
  now: Date = new Date(),
  timeZone: string = DEFAULT_REPORT_TIMEZONE,
): boolean {
  const tz = resolveReportTimeZone(timeZone);
  const local = getZonedParts(now, tz);
  return local.day === 1 && local.hour >= 9;
}

/**
 * Collects real database metrics for `accountId` over `[period.periodStart, period.periodEnd)`.
 */
export async function collectMonthlyReportMetrics(
  admin: SupabaseClient,
  accountId: string,
  period: MonthlyPeriod,
): Promise<MonthlyReportMetrics> {
  const startIso = period.periodStart.toISOString();
  const endIso = period.periodEnd.toISOString();

  const [
    accountRes,
    waRes,
    convsRes,
    newConvsRes,
    contactsTotalRes,
    newContactsRes,
    tagsTotalRes,
    dealsCreatedRes,
    dealsWonRes,
    dealsLostRes,
    openDealsRes,
    broadcastsRes,
    autoLogsRes,
    flowRunsRes,
    aiUsageRes,
    kbDocsRes,
  ] = await Promise.all([
    admin
      .from("accounts")
      .select("id, name, default_currency")
      .eq("id", accountId)
      .single(),
    admin
      .from("whatsapp_config")
      .select("status")
      .eq("account_id", accountId)
      .maybeSingle(),
    admin
      .from("conversations")
      .select("id")
      .eq("account_id", accountId),
    admin
      .from("conversations")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    admin
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId),
    admin
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    admin
      .from("tags")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId),
    admin
      .from("deals")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    admin
      .from("deals")
      .select("value")
      .eq("account_id", accountId)
      .eq("status", "won")
      .gte("updated_at", startIso)
      .lt("updated_at", endIso),
    admin
      .from("deals")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId)
      .eq("status", "lost")
      .gte("updated_at", startIso)
      .lt("updated_at", endIso),
    admin
      .from("deals")
      .select("value")
      .eq("account_id", accountId)
      .eq("status", "open"),
    admin
      .from("broadcasts")
      .select("sent_count, delivered_count, read_count, failed_count")
      .eq("account_id", accountId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    admin
      .from("automation_logs")
      .select("status")
      .eq("account_id", accountId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    admin
      .from("flow_runs")
      .select("status")
      .eq("account_id", accountId)
      .gte("started_at", startIso)
      .lt("started_at", endIso),
    admin
      .from("ai_usage_log")
      .select("total_tokens")
      .eq("account_id", accountId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    admin
      .from("ai_knowledge_documents")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId),
  ]);

  const conversationIds = (convsRes.data ?? []).map((c) => c.id as string);

  let messagesReceived = 0;
  let messagesSent = 0;
  let messagesFailed = 0;
  let messagesDelivered = 0;
  let aiRepliesSent = 0;

  // Query messages in batches of conversation IDs so large workspaces remain fast and bounded.
  for (let i = 0; i < conversationIds.length; i += 200) {
    const chunk = conversationIds.slice(i, i + 200);
    const { data: msgRows } = await admin
      .from("messages")
      .select("sender_type, status, ai_generated")
      .in("conversation_id", chunk)
      .gte("created_at", startIso)
      .lt("created_at", endIso);

    for (const m of msgRows ?? []) {
      if (m.sender_type === "customer") {
        messagesReceived += 1;
      } else {
        messagesSent += 1;
        if (m.status === "failed") messagesFailed += 1;
        if (m.status === "delivered" || m.status === "read") {
          messagesDelivered += 1;
        }
        if (m.ai_generated) aiRepliesSent += 1;
      }
    }
  }

  const wonDeals = dealsWonRes.data ?? [];
  const openDeals = openDealsRes.data ?? [];
  const broadcasts = broadcastsRes.data ?? [];
  const autoLogs = autoLogsRes.data ?? [];
  const flowRuns = flowRunsRes.data ?? [];
  const aiUsage = aiUsageRes.data ?? [];

  return {
    accountId,
    accountName: (accountRes.data?.name as string) ?? "WatBot Workspace",
    currency: (accountRes.data?.default_currency as string) ?? "USD",
    reportMonth: period.reportMonth,
    monthLabel: period.monthLabel,
    timeZone: period.timeZone,
    periodStartIso: startIso,
    periodEndIso: endIso,
    whatsappConnected: waRes.data?.status === "connected",
    communication: {
      messagesReceived,
      messagesSent,
      messagesFailed,
      messagesDelivered,
      totalConversations: conversationIds.length,
      newConversations: newConvsRes.count ?? 0,
    },
    customers: {
      totalContacts: contactsTotalRes.count ?? 0,
      newContacts: newContactsRes.count ?? 0,
      totalTags: tagsTotalRes.count ?? 0,
    },
    sales: {
      dealsCreated: dealsCreatedRes.count ?? 0,
      dealsWon: wonDeals.length,
      dealsLost: dealsLostRes.count ?? 0,
      dealsWonValue: wonDeals.reduce(
        (sum, d) => sum + Number((d.value as number | string | null) ?? 0),
        0,
      ),
      openDealsCount: openDeals.length,
      openPipelineValue: openDeals.reduce(
        (sum, d) => sum + Number((d.value as number | string | null) ?? 0),
        0,
      ),
    },
    broadcasts: {
      totalCampaigns: broadcasts.length,
      messagesSent: broadcasts.reduce((s, b) => s + ((b.sent_count as number) ?? 0), 0),
      messagesDelivered: broadcasts.reduce(
        (s, b) => s + ((b.delivered_count as number) ?? 0),
        0,
      ),
      messagesRead: broadcasts.reduce((s, b) => s + ((b.read_count as number) ?? 0), 0),
      messagesFailed: broadcasts.reduce(
        (s, b) => s + ((b.failed_count as number) ?? 0),
        0,
      ),
    },
    automations: {
      totalExecutions: autoLogs.length,
      successfulExecutions: autoLogs.filter((l) => l.status === "success").length,
      failedExecutions: autoLogs.filter((l) => l.status === "failed").length,
      flowRunsTotal: flowRuns.length,
      flowRunsFailed: flowRuns.filter((f) => f.status === "failed").length,
    },
    ai: {
      aiRepliesSent,
      aiCallsCount: aiUsage.length,
      aiTotalTokens: aiUsage.reduce(
        (s, r) => s + ((r.total_tokens as number) ?? 0),
        0,
      ),
      knowledgeDocumentsCount: kbDocsRes.count ?? 0,
    },
  };
}
