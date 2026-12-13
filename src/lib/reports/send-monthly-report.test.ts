import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const sendResendEmailMock = vi.fn();
const isResendConfiguredMock = vi.fn(() => true);

vi.mock("@/lib/email/resend", () => ({
  isResendConfigured: () => isResendConfiguredMock(),
  sendResendEmail: (...args: unknown[]) => sendResendEmailMock(...args),
}));

vi.mock("./monthly-metrics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./monthly-metrics")>();
  return {
    ...actual,
    collectMonthlyReportMetrics: vi.fn().mockResolvedValue({
      accountId: "acct-1",
      accountName: "WatBot Demo",
      currency: "INR",
      reportMonth: "2026-11",
      monthLabel: "November 2026",
      timeZone: "Asia/Kolkata",
      periodStartIso: "2026-10-31T18:30:00.000Z",
      periodEndIso: "2026-11-30T18:30:00.000Z",
      whatsappConnected: true,
      communication: {
        messagesReceived: 5,
        messagesSent: 7,
        messagesFailed: 0,
        messagesDelivered: 7,
        totalConversations: 3,
        newConversations: 2,
      },
      customers: { totalContacts: 10, newContacts: 2, totalTags: 1 },
      sales: {
        dealsCreated: 1,
        dealsWon: 1,
        dealsLost: 0,
        dealsWonValue: 1000,
        openDealsCount: 0,
        openPipelineValue: 0,
      },
      broadcasts: {
        totalCampaigns: 0,
        messagesSent: 0,
        messagesDelivered: 0,
        messagesRead: 0,
        messagesFailed: 0,
      },
      automations: {
        totalExecutions: 0,
        successfulExecutions: 0,
        failedExecutions: 0,
        flowRunsTotal: 0,
        flowRunsFailed: 0,
      },
      ai: {
        aiRepliesSent: 0,
        aiCallsCount: 0,
        aiTotalTokens: 0,
        knowledgeDocumentsCount: 0,
      },
    }),
  };
});

const { sendMonthlyReportForAccount } = await import("./send-monthly-report");

function makeFakeAdmin(opts: {
  existingHistory?: {
    id: string;
    status: string;
    attempt_count?: number;
    resend_message_id?: string | null;
  } | null;
  pref?: {
    enabled: boolean;
    recipient_email: string | null;
    timezone: string;
  } | null;
}) {
  const updates: Array<Record<string, unknown>> = [];
  const inserts: Array<Record<string, unknown>> = [];

  const from = (table: string) => {
    if (table === "accounts") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: "acct-1",
                name: "WatBot Demo",
                owner_user_id: "user-1",
                status: "active",
              },
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "monthly_report_preferences") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: opts.pref ?? {
                enabled: true,
                recipient_email: "owner@demo.test",
                timezone: "Asia/Kolkata",
              },
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { email: "fallback@demo.test" },
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "monthly_report_history") {
      return {
        select: () => {
          const chain = {
            eq: () => chain,
            maybeSingle: async () => ({
              data: opts.existingHistory ?? null,
              error: null,
            }),
          };
          return chain;
        },
        insert: (row: Record<string, unknown>) => {
          inserts.push(row);
          return {
            select: () => ({
              single: async () => ({ data: { id: "hist-1" }, error: null }),
            }),
          };
        },
        update: (patch: Record<string, unknown>) => {
          updates.push(patch);
          return {
            eq: async () => ({ error: null }),
          };
        },
      };
    }
    return {};
  };

  return {
    updates,
    inserts,
    client: { from } as unknown as SupabaseClient,
  };
}

describe("sendMonthlyReportForAccount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isResendConfiguredMock.mockReturnValue(true);
    sendResendEmailMock.mockResolvedValue({ ok: true, id: "re_123" });
  });

  it("skips sending when a scheduled report was already sent for the month (idempotency)", async () => {
    const fake = makeFakeAdmin({
      existingHistory: {
        id: "hist-existing",
        status: "sent",
        resend_message_id: "re_prev",
      },
    });

    const res = await sendMonthlyReportForAccount({
      accountId: "acct-1",
      now: new Date("2026-12-01T04:00:00Z"),
      adminClient: fake.client,
    });

    expect(res.ok).toBe(true);
    expect(res.skippedDuplicate).toBe(true);
    expect(res.status).toBe("skipped");
    expect(sendResendEmailMock).not.toHaveBeenCalled();
  });

  it("sends scheduled report via Resend and stores resend_message_id", async () => {
    const fake = makeFakeAdmin({ existingHistory: null });

    const res = await sendMonthlyReportForAccount({
      accountId: "acct-1",
      now: new Date("2026-12-01T04:00:00Z"),
      adminClient: fake.client,
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe("sent");
    expect(res.resendMessageId).toBe("re_123");
    expect(sendResendEmailMock).toHaveBeenCalledTimes(1);
    expect(fake.updates.at(-1)).toMatchObject({
      status: "sent",
      resend_message_id: "re_123",
    });
  });

  it("records failed history cleanly when Resend is unconfigured", async () => {
    isResendConfiguredMock.mockReturnValue(false);
    const fake = makeFakeAdmin({ existingHistory: null });

    const res = await sendMonthlyReportForAccount({
      accountId: "acct-1",
      isTest: true,
      now: new Date("2026-12-01T04:00:00Z"),
      adminClient: fake.client,
    });

    expect(res.ok).toBe(false);
    expect(res.status).toBe("failed");
    expect(res.error).toContain("Resend is not configured");
    expect(fake.updates.at(-1)).toMatchObject({ status: "failed" });
  });
});
