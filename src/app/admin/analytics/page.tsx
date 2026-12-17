"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, Download, Globe, Loader2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { BallxAnalyticsSummary } from "@/lib/admin/ballx-analytics";

interface AnalyticsData {
  rangeDays: number;
  dailyVolume: Array<{
    date: string;
    inbound: number;
    outbound: number;
    failed: number;
  }>;
  monthlyVolume: Array<{ month: string; inbound: number; outbound: number }>;
  broadcastStats: {
    total: number;
    sentMessages: number;
    deliveredMessages: number;
    readMessages: number;
    failedMessages: number;
  };
  executionStats: {
    automationTotal: number;
    automationSuccess: number;
    automationFailed: number;
    flowTotal: number;
    flowCompleted: number;
    flowFailed: number;
  };
  aiStats: {
    calls: number;
    totalTokens: number;
    autoReplyCalls: number;
    draftCalls: number;
  };
  aiProviderBreakdown?: Array<{
    provider: string;
    calls: number;
    totalTokens: number;
  }>;
  deliveryMetrics?: {
    totalMessages: number;
    inboundMessages: number;
    outboundMessages: number;
    failedMessages: number;
    failureRatePct: number;
    aiRepliesCount: number;
    broadcastDeliveryRatePct: number;
    broadcastReadRatePct: number;
    automationSuccessRatePct: number;
    flowSuccessRatePct: number;
  };
  crmMetrics?: {
    newContacts: number;
    newConversations: number;
    openConversations: number;
    closedConversations: number;
    newDeals: number;
    wonDeals: number;
    wonDealsValue: number;
  };
  whatsappOnboarding?: {
    totalConfigs: number;
    connected: number;
    embeddedSignup: number;
    manual: number;
    coexistence: number;
  };
  ballx?: BallxAnalyticsSummary;
  apiStats: {
    activeKeys: number;
    usedInWindow: number;
  };
  failedWebhookEndpoints: Array<{
    id: string;
    account_id: string;
    url: string;
    is_active: boolean;
    failure_count: number;
  }>;
}

export default function AdminAnalyticsPage() {
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?range=${range}`, {
        cache: "no-store",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load analytics");
      setData(body);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  const bx = data?.ballx;
  const dm = data?.deliveryMetrics;
  const crm = data?.crmMetrics;
  const waOnboard = data?.whatsappOnboarding;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Platform &amp; BALLX Analytics
          </h1>
          <p className="text-sm text-muted-foreground">
            Comprehensive telemetry for Core WatBot, messaging reliability, AI providers, CRM funnel, and BALLX Partner operations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([7, 30, 90] as const).map((d) => (
            <Button
              key={d}
              size="sm"
              variant={range === d ? "default" : "outline"}
              onClick={() => setRange(d)}
            >
              {d} days
            </Button>
          ))}
          <a
            href={`/api/admin/analytics?range=${range}&format=csv`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
          >
            <Download className="size-3.5" />
            Export Platform CSV
          </a>
          <a
            href={`/api/admin/ballx?range=${range}&format=csv`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
          >
            <Download className="size-3.5" />
            Export BALLX CSV
          </a>
        </div>
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      ) : (
        <>
          {/* Core Platform Operations */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card size="sm">
              <CardContent className="pt-2">
                <p className="text-xs text-muted-foreground">Broadcasts ({range}d)</p>
                <p className="mt-1 text-2xl font-bold">
                  {data.broadcastStats.total}
                </p>
                <p className="text-xs text-muted-foreground">
                  {dm ? `${dm.broadcastDeliveryRatePct}% delivered · ${dm.broadcastReadRatePct}% read` : `${data.broadcastStats.deliveredMessages} delivered`}
                </p>
              </CardContent>
            </Card>
            <Card size="sm">
              <CardContent className="pt-2">
                <p className="text-xs text-muted-foreground">
                  Automations &amp; Flows
                </p>
                <p className="mt-1 text-2xl font-bold">
                  {data.executionStats.automationTotal +
                    data.executionStats.flowTotal}
                </p>
                <p className="text-xs text-muted-foreground">
                  {dm
                    ? `Auto ${dm.automationSuccessRatePct}% ok · Flow ${dm.flowSuccessRatePct}% ok`
                    : `${data.executionStats.automationFailed + data.executionStats.flowFailed} failed runs`}
                </p>
              </CardContent>
            </Card>
            <Card size="sm">
              <CardContent className="pt-2">
                <p className="text-xs text-muted-foreground">AI Calls &amp; Tokens</p>
                <p className="mt-1 text-2xl font-bold">{data.aiStats.calls.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">
                  {data.aiStats.totalTokens.toLocaleString()} tokens · {data.aiStats.autoReplyCalls} auto / {data.aiStats.draftCalls} drafts
                </p>
              </CardContent>
            </Card>
            <Card size="sm">
              <CardContent className="pt-2">
                <p className="text-xs text-muted-foreground">Outbound Reliability</p>
                <p className="mt-1 text-2xl font-bold">
                  {dm ? `${(100 - dm.failureRatePct).toFixed(1)}%` : "100%"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {dm ? `${dm.failedMessages} failed / ${dm.outboundMessages} outbound · ${data.apiStats.activeKeys} API keys` : `${data.apiStats.activeKeys} keys`}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* CRM Funnel & Onboarding Breakdown */}
          {(crm || waOnboard) && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {crm && (
                <>
                  <Card size="sm">
                    <CardContent className="pt-2">
                      <p className="text-xs text-muted-foreground">New Contacts ({range}d)</p>
                      <p className="mt-1 text-2xl font-bold">{crm.newContacts.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">
                        {crm.newConversations} new conversations
                      </p>
                    </CardContent>
                  </Card>
                  <Card size="sm">
                    <CardContent className="pt-2">
                      <p className="text-xs text-muted-foreground">Inbox Thread State</p>
                      <p className="mt-1 text-2xl font-bold">
                        {crm.openConversations.toLocaleString()} open
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {crm.closedConversations.toLocaleString()} closed
                      </p>
                    </CardContent>
                  </Card>
                  <Card size="sm">
                    <CardContent className="pt-2">
                      <p className="text-xs text-muted-foreground">Pipeline Deals</p>
                      <p className="mt-1 text-2xl font-bold">
                        {crm.wonDeals.toLocaleString()} won
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {crm.newDeals} created in {range}d
                      </p>
                    </CardContent>
                  </Card>
                </>
              )}
              {waOnboard && (
                <Card size="sm">
                  <CardContent className="pt-2">
                    <p className="text-xs text-muted-foreground">WhatsApp Onboarding</p>
                    <p className="mt-1 text-2xl font-bold">
                      {waOnboard.connected} / {waOnboard.totalConfigs}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {waOnboard.embeddedSignup} Embedded ({waOnboard.coexistence} Coex) · {waOnboard.manual} Manual
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* BALLX Partnership Analytics Panel */}
          {bx && (
            <Card className="border-emerald-500/30 bg-emerald-950/5">
              <CardHeader className="flex flex-row items-center justify-between gap-4 pb-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Globe className="size-4 text-emerald-500" />
                    BALLX Partnership Analytics ({range}d window)
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Merchants, WhatsApp Coexistence adoption, AI quota burn &amp; alerts, estimated revenue split, and partner webhooks.
                  </p>
                </div>
                <Link
                  href="/admin/ballx"
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
                >
                  Detailed BALLX Dashboard
                  <ArrowRight className="size-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-border bg-card/70 p-3">
                    <p className="text-xs text-muted-foreground">BALLX Merchants</p>
                    <p className="mt-1 text-xl font-bold">{bx.totalMerchants}</p>
                    <p className="text-xs text-muted-foreground">
                      {bx.activeMerchants} active · {bx.suspendedMerchants} suspended · {bx.canceledMerchants} canceled
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-card/70 p-3">
                    <p className="text-xs text-muted-foreground">WhatsApp &amp; Coexistence</p>
                    <p className="mt-1 text-xl font-bold">{bx.connectedWhatsapp} connected</p>
                    <p className="text-xs text-muted-foreground">
                      {bx.embeddedSignupConnected} Embedded · {bx.coexistenceEnabled} Coexistence
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-card/70 p-3">
                    <p className="text-xs text-muted-foreground">Monthly AI Quota</p>
                    <p className="mt-1 text-xl font-bold">
                      {bx.totalAiRepliesUsed.toLocaleString()} / {bx.totalAiLimit.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {bx.merchantsAt90Pct} at ≥90% · {bx.merchantsExhausted} exhausted · ~${bx.estimatedAiCostUsd.toFixed(2)} AI cost
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-card/70 p-3">
                    <p className="text-xs text-muted-foreground">Est. Revenue Split (BRL)</p>
                    <p className="mt-1 text-xl font-bold">
                      R$ {bx.estimatedGrossBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-xs text-emerald-500 font-medium">
                      Sell Tech (35%): R$ {bx.sellTechShare35Brl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} · BALLX (65%): R$ {bx.ballxShare65Brl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Daily Message Volume</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.dailyVolume}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => v.slice(5)}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="inbound" name="Inbound" fill="#16A34A" />
                    <Bar dataKey="outbound" name="Outbound" fill="#0EA5E9" />
                    <Bar dataKey="failed" name="Failed" fill="#EF4444" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Monthly Message Volume</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyVolume}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="inbound" name="Inbound" fill="#16A34A" />
                    <Bar dataKey="outbound" name="Outbound" fill="#0EA5E9" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* AI Provider Breakdown */}
          {data.aiProviderBreakdown && data.aiProviderBreakdown.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>AI Provider Breakdown ({range}d)</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2 pr-4">Provider</th>
                        <th className="py-2 pr-4">Calls</th>
                        <th className="py-2">Total Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.aiProviderBreakdown.map((p) => (
                        <tr key={p.provider}>
                          <td className="py-2 pr-4 font-medium capitalize">
                            {p.provider}
                          </td>
                          <td className="py-2 pr-4">{p.calls.toLocaleString()}</td>
                          <td className="py-2">{p.totalTokens.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Webhook Endpoints with Failures</CardTitle>
            </CardHeader>
            <CardContent>
              {data.failedWebhookEndpoints.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No outbound webhook delivery failures recorded.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2 pr-4">Endpoint URL</th>
                        <th className="py-2 pr-4">Failures</th>
                        <th className="py-2">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.failedWebhookEndpoints.map((w) => (
                        <tr key={w.id}>
                          <td className="py-2 pr-4 font-mono">{w.url}</td>
                          <td className="py-2 pr-4 font-semibold text-destructive">
                            {w.failure_count}
                          </td>
                          <td className="py-2">
                            <Badge variant={w.is_active ? "outline" : "destructive"}>
                              {w.is_active ? "Active" : "Auto-disabled"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
