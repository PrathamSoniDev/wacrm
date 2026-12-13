import { BRAND, getSiteUrl, getWhatsAppSupportUrl } from "@/lib/brand";
import type { MonthlyReportMetrics } from "./monthly-metrics";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function renderMonthlyReportEmail(
  metrics: MonthlyReportMetrics,
  options: { isTest?: boolean; siteUrl?: string } = {},
): { subject: string; html: string; text: string } {
  const baseUrl = (options.siteUrl ?? getSiteUrl()).replace(/\/+$/, "");
  const dashboardUrl = `${baseUrl}/dashboard`;
  const preferencesUrl = `${baseUrl}/settings?tab=reports`;
  const whatsappUrl = getWhatsAppSupportUrl();

  const subject = `${options.isTest ? "[Test] " : ""}Your WatBot Monthly Business Report – ${metrics.monthLabel}`;
  const safeWorkspace = escapeHtml(metrics.accountName);
  const safeMonth = escapeHtml(metrics.monthLabel);
  const safeTz = escapeHtml(metrics.timeZone);
  const wonValueFormatted = fmtMoney(metrics.sales.dealsWonValue, metrics.currency);
  const openPipelineFormatted = fmtMoney(
    metrics.sales.openPipelineValue,
    metrics.currency,
  );

  const metricCell = (label: string, value: string | number, sub?: string) => `
    <td width="50%" style="padding:8px;vertical-align:top;">
      <div style="border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;background:#F8FAFC;">
        <div style="font-size:11px;font-weight:600;color:#64748B;text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(label)}</div>
        <div style="margin-top:4px;font-size:20px;font-weight:700;color:#0F172A;">${escapeHtml(String(value))}</div>
        ${sub ? `<div style="margin-top:2px;font-size:11px;color:#64748B;">${escapeHtml(sub)}</div>` : ""}
      </div>
    </td>
  `;

  const sectionHeading = (title: string) => `
    <tr>
      <td colspan="2" style="padding:20px 0 8px 0;font-size:14px;font-weight:700;color:#0F172A;border-bottom:1px solid #E2E8F0;">
        ${escapeHtml(title)}
      </td>
    </tr>
  `;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border-radius:14px;overflow:hidden;border:1px solid #E2E8F0;">
          <!-- Header -->
          <tr>
            <td style="background-color:#0F172A;padding:24px 28px;color:#FFFFFF;">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:12px;">
                    <img src="${escapeHtml(`${baseUrl}${BRAND.iconPath}`)}" alt="${escapeHtml(BRAND.name)}" width="44" height="44" style="display:block;border-radius:10px;" />
                  </td>
                  <td style="vertical-align:middle;">
                    <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">
                      ${escapeHtml(BRAND.name)}
                    </div>
                    <div style="margin-top:2px;font-size:12px;color:#94A3B8;">
                      ${escapeHtml(BRAND.subtitle)} · ${escapeHtml(BRAND.tagline)}
                    </div>
                  </td>
                </tr>
              </table>
              <h1 style="margin:16px 0 4px 0;font-size:20px;font-weight:700;color:#FFFFFF;">
                Monthly Business Report — ${safeMonth}
              </h1>
              <p style="margin:0;font-size:13px;color:#CBD5E1;">
                Workspace: <strong>${safeWorkspace}</strong> · Timezone: ${safeTz}
              </p>
            </td>
          </tr>

          ${
            options.isTest
              ? `<tr><td style="background-color:#ECFDF5;padding:10px 28px;font-size:12px;color:#065F46;border-bottom:1px solid #A7F3D0;">
                  <strong>Test Report:</strong> Triggered manually from WatBot settings or Super Admin for ${safeMonth}.
                </td></tr>`
              : ""
          }

          <!-- Body Metrics -->
          <tr>
            <td style="padding:12px 20px 24px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                ${sectionHeading("Account Overview")}
                <tr>
                  ${metricCell("Workspace", metrics.accountName, `Currency: ${metrics.currency}`)}
                  ${metricCell("WhatsApp Status", metrics.whatsappConnected ? "Connected" : "Disconnected", `Period: ${metrics.monthLabel}`)}
                </tr>

                ${sectionHeading("WhatsApp Communication")}
                <tr>
                  ${metricCell("Messages Received", metrics.communication.messagesReceived)}
                  ${metricCell("Messages Sent", metrics.communication.messagesSent, `${metrics.communication.messagesDelivered} delivered · ${metrics.communication.messagesFailed} failed`)}
                </tr>
                <tr>
                  ${metricCell("New Conversations", metrics.communication.newConversations)}
                  ${metricCell("Total Conversations", metrics.communication.totalConversations)}
                </tr>

                ${sectionHeading("Customer Management")}
                <tr>
                  ${metricCell("Total Contacts", metrics.customers.totalContacts)}
                  ${metricCell("New Contacts Added", metrics.customers.newContacts, `${metrics.customers.totalTags} active tags`)}
                </tr>

                ${sectionHeading("Sales Performance")}
                <tr>
                  ${metricCell("Deals Created", metrics.sales.dealsCreated, `${metrics.sales.openDealsCount} open (${openPipelineFormatted})`)}
                  ${metricCell("Deals Won / Lost", `${metrics.sales.dealsWon} / ${metrics.sales.dealsLost}`, `Won value: ${wonValueFormatted}`)}
                </tr>

                ${sectionHeading("Broadcast Performance")}
                <tr>
                  ${metricCell("Broadcast Campaigns", metrics.broadcasts.totalCampaigns, `${metrics.broadcasts.messagesSent} messages sent`)}
                  ${metricCell("Delivery & Reads", `${metrics.broadcasts.messagesDelivered} delivered`, `${metrics.broadcasts.messagesRead} read · ${metrics.broadcasts.messagesFailed} failed`)}
                </tr>

                ${sectionHeading("Automation Performance")}
                <tr>
                  ${metricCell("Automations Executed", metrics.automations.totalExecutions, `${metrics.automations.successfulExecutions} succeeded · ${metrics.automations.failedExecutions} failed`)}
                  ${metricCell("Visual Flow Runs", metrics.automations.flowRunsTotal, `${metrics.automations.flowRunsFailed} failed`)}
                </tr>

                ${sectionHeading("AI Activity")}
                <tr>
                  ${metricCell("AI Replies Sent", metrics.ai.aiRepliesSent, `${metrics.ai.aiCallsCount} total AI calls (${metrics.ai.aiTotalTokens.toLocaleString("en-US")} tokens)`)}
                  ${metricCell("Knowledge Base Docs", metrics.ai.knowledgeDocumentsCount)}
                </tr>
              </table>

              <!-- CTA Button -->
              <div style="margin-top:26px;text-align:center;">
                <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background-color:#16A34A;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:12px 26px;border-radius:8px;">
                  Open WatBot Dashboard
                </a>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:20px 28px;font-size:12px;color:#64748B;line-height:1.6;">
              <div style="font-weight:700;color:#0F172A;">${escapeHtml(BRAND.fullName)}</div>
              <div style="margin-top:4px;">
                Website: <a href="${escapeHtml(BRAND.website)}" style="color:#16A34A;text-decoration:none;">${escapeHtml(BRAND.website)}</a><br/>
                Email: <a href="${escapeHtml(BRAND.emailHref)}" style="color:#16A34A;text-decoration:none;">${escapeHtml(BRAND.email)}</a> ·
                Phone: <a href="${escapeHtml(BRAND.phoneHref)}" style="color:#16A34A;text-decoration:none;">${escapeHtml(BRAND.phoneDisplay)}</a><br/>
                WhatsApp Support: <a href="${escapeHtml(whatsappUrl)}" style="color:#16A34A;text-decoration:none;">Chat with WatBot Support</a>
              </div>
              <div style="margin-top:10px;">
                <a href="${escapeHtml(preferencesUrl)}" style="color:#475569;text-decoration:underline;">
                  Manage monthly report preferences or unsubscribe
                </a>
              </div>
              <div style="margin-top:8px;font-size:11px;color:#94A3B8;">
                ${escapeHtml(BRAND.copyright)}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `${BRAND.fullName} — Monthly Business Report (${metrics.monthLabel})`,
    `Workspace: ${metrics.accountName} (${metrics.timeZone})`,
    "",
    `Account Overview: WhatsApp ${metrics.whatsappConnected ? "Connected" : "Disconnected"}`,
    `WhatsApp Communication: ${metrics.communication.messagesReceived} received, ${metrics.communication.messagesSent} sent (${metrics.communication.messagesDelivered} delivered, ${metrics.communication.messagesFailed} failed), ${metrics.communication.newConversations} new conversations (${metrics.communication.totalConversations} total)`,
    `Customer Management: ${metrics.customers.totalContacts} total contacts, ${metrics.customers.newContacts} new contacts, ${metrics.customers.totalTags} tags`,
    `Sales Performance: ${metrics.sales.dealsCreated} created, ${metrics.sales.dealsWon} won (${wonValueFormatted}), ${metrics.sales.dealsLost} lost, ${metrics.sales.openDealsCount} open (${openPipelineFormatted})`,
    `Broadcasts: ${metrics.broadcasts.totalCampaigns} campaigns, ${metrics.broadcasts.messagesSent} sent, ${metrics.broadcasts.messagesDelivered} delivered, ${metrics.broadcasts.messagesRead} read, ${metrics.broadcasts.messagesFailed} failed`,
    `Automations: ${metrics.automations.totalExecutions} executions (${metrics.automations.successfulExecutions} succeeded, ${metrics.automations.failedExecutions} failed), ${metrics.automations.flowRunsTotal} flow runs (${metrics.automations.flowRunsFailed} failed)`,
    `AI Activity: ${metrics.ai.aiRepliesSent} AI replies, ${metrics.ai.aiCallsCount} calls, ${metrics.ai.aiTotalTokens} tokens, ${metrics.ai.knowledgeDocumentsCount} KB docs`,
    "",
    `Open Dashboard: ${dashboardUrl}`,
    `Manage report preferences: ${preferencesUrl}`,
    `Support: ${BRAND.email} | ${BRAND.phoneDisplay} | ${whatsappUrl}`,
    BRAND.copyright,
  ].join("\n");

  return { subject, html, text };
}
