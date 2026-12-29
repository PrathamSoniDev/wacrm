"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  Coins,
  Download,
  Loader2,
  PlugZap,
  RefreshCw,
  Webhook,
} from "lucide-react";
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
import { PartnerAuditLogsCard } from "@/components/admin/partner-audit-logs-card";
import { PartnerAiControlsCard } from "@/components/admin/partner-ai-controls-card";
import type { BallxAnalyticsSummary } from "@/lib/admin/ballx-analytics";

export default function AdminBallxAnalyticsPage() {
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<BallxAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/ballx?range=${range}`, {
        cache: "no-store",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load BALLX analytics");
      setData(body);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load BALLX analytics");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            BALLX Partnership Analytics
          </h1>
          <p className="text-sm text-muted-foreground">
            Track 1 merchant provisioning, WhatsApp Embedded Signup &amp; Coexistence status, AI quota consumption, 35% / 65% revenue split, and webhook delivery telemetry.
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
            href={`/api/admin/ballx?range=${range}&format=csv`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
          >
            <Download className="size-3.5" />
            Export CSV
          </a>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      ) : data ? (
        <>
          {data.migrationPending && (
            <Card className="border-amber-500/40 bg-amber-950/10">
              <CardContent className="flex items-center gap-3 py-4 text-sm text-amber-300">
                <AlertTriangle className="size-5 shrink-0" />
                <span>
                  Migration <code className="font-mono">064_ballx_partner_integration.sql</code> is not yet applied on the connected database. Push Supabase migrations to populate live BALLX merchant &amp; quota telemetry.
                </span>
              </CardContent>
            </Card>
          )}

          {/* Top KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card size="sm">
              <CardContent className="flex items-center justify-between pt-2">
                <div>
                  <p className="text-xs text-muted-foreground">Total Merchants</p>
                  <p className="mt-1 text-2xl font-bold">{data.totalMerchants}</p>
                  <p className="text-xs text-muted-foreground">
                    {data.activeMerchants} active · {data.suspendedMerchants} suspended · {data.canceledMerchants} canceled
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Building2 className="size-4" />
                </div>
              </CardContent>
            </Card>

            <Card size="sm">
              <CardContent className="flex items-center justify-between pt-2">
                <div>
                  <p className="text-xs text-muted-foreground">WhatsApp Connected</p>
                  <p className="mt-1 text-2xl font-bold">{data.connectedWhatsapp}</p>
                  <p className="text-xs text-muted-foreground">
                    {data.embeddedSignupConnected} Embedded · {data.coexistenceEnabled} Coexistence
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
                  <PlugZap className="size-4" />
                </div>
              </CardContent>
            </Card>

            <Card size="sm">
              <CardContent className="flex items-center justify-between pt-2">
                <div>
                  <p className="text-xs text-muted-foreground">AI Quota &amp; Cost ({range}d)</p>
                  <p className="mt-1 text-2xl font-bold">
                    {data.totalAiRepliesUsed.toLocaleString()} / {data.totalAiLimit.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {data.aiUtilizationPct}% · {data.merchantsAt90Pct} ≥90% · {data.merchantsExhausted} full (~${data.estimatedAiCostUsd.toFixed(2)})
                  </p>
                  {data.internalBallxAccounts > 0 && (
                    <p className="mt-0.5 text-[11px] font-medium text-emerald-500">
                      Assistente BALLX: {data.internalBallxAiTokensWindow.toLocaleString()} tok · ${data.internalBallxActualAiCostUsd.toFixed(4)} actual cost
                    </p>
                  )}
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-500/10 text-purple-500">
                  <Bot className="size-4" />
                </div>
              </CardContent>
            </Card>

            <Card size="sm">
              <CardContent className="flex items-center justify-between pt-2">
                <div>
                  <p className="text-xs text-muted-foreground">Estimated Gross (BRL)</p>
                  <p className="mt-1 text-2xl font-bold">
                    R$ {data.estimatedGrossBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-xs text-emerald-500 font-medium">
                    35% Sell Tech: R$ {data.sellTechShare35Brl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
                  <Coins className="size-4" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Revenue Breakdown & Plan Distribution */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Plans Breakdown (Active &amp; Provisioned)</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                {data.planBreakdown.length === 0 ? (
                  <p className="py-16 text-center text-sm text-muted-foreground">
                    No BALLX merchant workspaces provisioned yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.planBreakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="plan" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Merchants" fill="#16A34A" />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Partnership Economics &amp; Volume</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Plan MRR Estimate</p>
                  <p className="mt-1 text-lg font-bold">
                    R$ {data.estimatedPlanMrrBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">AI Pack Add-ons ({range}d)</p>
                  <p className="mt-1 text-lg font-bold">
                    R$ {data.estimatedAddonBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {data.totalExtraCredits.toLocaleString()} extra credits
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Sell Tech 35% / BALLX 65%</p>
                  <p className="mt-1 text-sm font-semibold text-emerald-500">
                    R$ {data.sellTechShare35Brl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} / R$ {data.ballxShare65Brl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">CRM Activity ({range}d)</p>
                  <p className="mt-1 text-sm font-semibold">
                    {data.totalLeads.toLocaleString()} leads · {data.messagesWindow.toLocaleString()} msgs
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Per-Merchant Table */}
          <Card>
            <CardHeader>
              <CardTitle>BALLX Merchant Workspaces</CardTitle>
            </CardHeader>
            <CardContent>
              {data.merchants.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No BALLX merchants found yet. Once BALLX calls <code className="font-mono">POST /api/partner/v1/merchants</code>, metrics appear here live.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2 pr-4">Merchant</th>
                        <th className="py-2 pr-4">Plan / Status</th>
                        <th className="py-2 pr-4">WhatsApp</th>
                        <th className="py-2 pr-4">AI Quota</th>
                        <th className="py-2 pr-4">Leads</th>
                        <th className="py-2">Msgs ({range}d)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.merchants.map((m) => (
                        <tr key={m.accountId}>
                          <td className="py-2.5 pr-4">
                            <p className="font-medium text-foreground">{m.businessName}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {m.externalMerchantId ?? m.accountId.slice(0, 8)}
                            </p>
                          </td>
                          <td className="py-2.5 pr-4">
                            <div className="flex items-center gap-1.5">
                              <Badge variant="outline" className="capitalize">{m.plan}</Badge>
                              <Badge
                                variant={
                                  m.status === "active"
                                    ? "outline"
                                    : "destructive"
                                }
                              >
                                {m.status}
                              </Badge>
                            </div>
                          </td>
                          <td className="py-2.5 pr-4">
                            {m.whatsappConnected ? (
                              <span className="inline-flex items-center gap-1 text-emerald-500">
                                <CheckCircle2 className="size-3.5" />
                                {m.displayPhone || "Connected"}
                                {m.coexistenceEnabled ? " (Coex)" : ""}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Disconnected</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-4">
                            <span
                              className={cn(
                                "font-medium",
                                m.utilizationPct >= 100
                                  ? "text-destructive"
                                  : m.utilizationPct >= 90
                                    ? "text-amber-400"
                                    : "text-foreground",
                              )}
                            >
                              {m.aiUsed} / {m.aiLimit} ({m.utilizationPct}%)
                            </span>
                          </td>
                          <td className="py-2.5 pr-4">{m.leadsCount}</td>
                          <td className="py-2.5">{m.messagesWindow}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Partner Webhook Deliveries */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <Webhook className="size-4 text-primary" />
                Recent Partner Webhooks (WatBot → BALLX)
              </CardTitle>
              <Badge variant="outline">
                {data.webhooksDelivered}/{data.webhooksTotal} delivered ({data.webhookSuccessRatePct}%)
              </Badge>
            </CardHeader>
            <CardContent>
              {data.recentWebhookDeliveries.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No partner webhook deliveries recorded in this period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2 pr-4">Event</th>
                        <th className="py-2 pr-4">Delivery ID</th>
                        <th className="py-2 pr-4">HTTP</th>
                        <th className="py-2">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.recentWebhookDeliveries.map((w) => (
                        <tr key={w.id}>
                          <td className="py-2 pr-4 font-mono">{w.event_type}</td>
                          <td className="py-2 pr-4 font-mono text-muted-foreground">{w.delivery_id}</td>
                          <td className="py-2 pr-4">
                            <Badge variant={w.success ? "outline" : "destructive"}>
                              {w.success ? `OK (${w.status_code ?? 200})` : `Fail (${w.status_code ?? "err"})`}
                            </Badge>
                          </td>
                          <td className="py-2 text-muted-foreground">
                            {new Date(w.created_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Partner AI & Feature Controls */}
          <PartnerAiControlsCard />

          {/* Partner Audit Logs */}
          <PartnerAuditLogsCard range={range} />
        </>
      ) : null}
    </div>
  );
}
