import { describe, expect, it } from "vitest";
import { renderMonthlyReportEmail } from "./monthly-template";
import type { MonthlyReportMetrics } from "./monthly-metrics";

const SAMPLE_METRICS: MonthlyReportMetrics = {
  accountId: "acct-1",
  accountName: "Acme <Corp>",
  currency: "INR",
  reportMonth: "2026-11",
  monthLabel: "November 2026",
  timeZone: "Asia/Kolkata",
  periodStartIso: "2026-10-31T18:30:00.000Z",
  periodEndIso: "2026-11-30T18:30:00.000Z",
  whatsappConnected: true,
  communication: {
    messagesReceived: 120,
    messagesSent: 150,
    messagesFailed: 2,
    messagesDelivered: 145,
    totalConversations: 64,
    newConversations: 18,
  },
  customers: {
    totalContacts: 310,
    newContacts: 42,
    totalTags: 7,
  },
  sales: {
    dealsCreated: 11,
    dealsWon: 4,
    dealsLost: 1,
    dealsWonValue: 45000,
    openDealsCount: 6,
    openPipelineValue: 75000,
  },
  broadcasts: {
    totalCampaigns: 2,
    messagesSent: 100,
    messagesDelivered: 96,
    messagesRead: 80,
    messagesFailed: 4,
  },
  automations: {
    totalExecutions: 55,
    successfulExecutions: 53,
    failedExecutions: 2,
    flowRunsTotal: 19,
    flowRunsFailed: 1,
  },
  ai: {
    aiRepliesSent: 29,
    aiCallsCount: 41,
    aiTotalTokens: 18400,
    knowledgeDocumentsCount: 5,
  },
};

describe("renderMonthlyReportEmail", () => {
  it("renders subject, HTML, and plain text with escaped workspace name and WatBot branding", () => {
    const out = renderMonthlyReportEmail(SAMPLE_METRICS, {
      siteUrl: "https://watbot.test",
    });

    expect(out.subject).toBe(
      "Your WatBot Monthly Business Report – November 2026",
    );
    expect(out.html).toContain("Acme &lt;Corp&gt;");
    expect(out.html).toContain("Sell Tech IND. Productions");
    expect(out.html).toContain("https://wa.me/918107734889");
    expect(out.html).toContain("https://watbot.test/dashboard");
    expect(out.html).toContain("https://watbot.test/settings?tab=reports");
    expect(out.html).toContain("Messages Received");
    expect(out.text).toContain("120 received");
  });

  it("marks test reports clearly", () => {
    const out = renderMonthlyReportEmail(SAMPLE_METRICS, { isTest: true });
    expect(out.subject.startsWith("[Test] ")).toBe(true);
    expect(out.html).toContain("Test Report:");
  });
});
