"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  Building2,
  Coins,
  Globe,
  IndianRupee,
  Loader2,
  Mail,
  MessageSquare,
  PlugZap,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Users,
  Workflow,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface OverviewResponse {
  metrics: {
    totalAccounts: number;
    activeAccounts: number;
    suspendedAccounts: number;
    totalUsers: number;
    connectedWhatsappAccounts: number;
    totalContacts: number;
    totalConversations: number;
    totalMessages: number;
    totalBroadcasts: number;
    totalAutomations: number;
    monthlyActiveAccounts: number;
    messagesLast30Days: number;
  };
  platformBreakdown?: {
    directWorkspaces: number;
    ballxWorkspaces: number;
    embeddedSignupConnected: number;
    coexistenceConnected: number;
    aiGeneratedReplies30d: number;
    totalDeals: number;
    wonDealsCount: number;
    wonDealsValue: number;
    paidSubscriptionsCount: number;
    subscriptionRevenueInr: number;
  };
  ballxSummary?: {
    migrationPending: boolean;
    totalMerchants: number;
    activeMerchants: number;
    connectedWhatsapp: number;
    coexistenceEnabled: number;
    aiRepliesUsed: number;
    aiRepliesLimit: number;
    aiUtilizationPct: number;
    estimatedGrossBrl: number;
    sellTechShare35Brl: number;
    ballxShare65Brl: number;
    webhookSuccessRatePct: number;
  };
  charts: {
    registrationTrend: Array<{ month: string; registrations: number }>;
    messageVolume: Array<{
      date: string;
      inbound: number;
      outbound: number;
      total: number;
    }>;
    accountStatusBreakdown: Array<{ name: string; value: number }>;
  };
  recentActivity: Array<{
    id: string;
    admin_email: string | null;
    action: string;
    target_type: string;
    target_id: string | null;
    created_at: string;
  }>;
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to load platform overview");
      }
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-7 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-destructive">{error ?? "Unavailable"}</p>
          <Button variant="outline" onClick={load}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const m = data.metrics;
  const pb = data.platformBreakdown;
  const bx = data.ballxSummary;

  const cards = [
    { label: "Total Workspaces", value: m.totalAccounts, icon: Building2 },
    { label: "Active Workspaces", value: m.activeAccounts, icon: ShieldCheck },
    { label: "Suspended Workspaces", value: m.suspendedAccounts, icon: ShieldAlert },
    { label: "Registered Users", value: m.totalUsers, icon: Users },
    { label: "WhatsApp Connected", value: m.connectedWhatsappAccounts, icon: PlugZap },
    { label: "Total Contacts", value: m.totalContacts, icon: Users },
    { label: "Total Conversations", value: m.totalConversations, icon: MessageSquare },
    { label: "Messages Processed", value: m.totalMessages, icon: Mail },
    { label: "Total Broadcasts", value: m.totalBroadcasts, icon: Radio },
    { label: "Automations & Flows", value: m.totalAutomations, icon: Workflow },
    { label: "Monthly Active Accounts", value: m.monthlyActiveAccounts, icon: Activity },
    { label: "Messages (30d)", value: m.messagesLast30Days, icon: MessageSquare },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Platform Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            Live database metrics across all registered WatBot &amp; BALLX partner workspaces.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/ballx"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
          >
            <Globe className="size-3.5" />
            BALLX Analytics
          </Link>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* 12 real KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((item) => (
          <Card key={item.label} size="sm">
            <CardContent className="flex items-center justify-between pt-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {item.label}
                </p>
                <p className="mt-1 text-2xl font-bold text-foreground">
                  {item.value.toLocaleString()}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <item.icon className="size-4" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Platform Breakdown & Revenue Highlights */}
      {pb && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card size="sm">
            <CardContent className="flex items-center justify-between pt-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Direct vs BALLX Workspaces
                </p>
                <p className="mt-1 text-2xl font-bold">
                  {pb.directWorkspaces} / {pb.ballxWorkspaces}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
                <Globe className="size-4" />
              </div>
            </CardContent>
          </Card>

          <Card size="sm">
            <CardContent className="flex items-center justify-between pt-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Embedded / Coexistence
                </p>
                <p className="mt-1 text-2xl font-bold">
                  {pb.embeddedSignupConnected} / {pb.coexistenceConnected}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/10 text-sky-500">
                <Smartphone className="size-4" />
              </div>
            </CardContent>
          </Card>

          <Card size="sm">
            <CardContent className="flex items-center justify-between pt-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  AI Replies (30d)
                </p>
                <p className="mt-1 text-2xl font-bold">
                  {pb.aiGeneratedReplies30d.toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground">
                  {pb.wonDealsCount} won deals ({pb.totalDeals} total)
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-500/10 text-purple-500">
                <Bot className="size-4" />
              </div>
            </CardContent>
          </Card>

          <Card size="sm">
            <CardContent className="flex items-center justify-between pt-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Direct Subscriptions (INR)
                </p>
                <p className="mt-1 text-2xl font-bold">
                  ₹{pb.subscriptionRevenueInr.toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground">
                  {pb.paidSubscriptionsCount} paid annual plans
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
                <IndianRupee className="size-4" />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* BALLX Partnership Summary Card */}
      {bx && (
        <Card className="border-emerald-500/30 bg-emerald-950/5">
          <CardHeader className="flex flex-row items-center justify-between gap-4 pb-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Coins className="size-4 text-emerald-500" />
                BALLX Partnership Summary (Brazil Track 1)
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {bx.migrationPending
                  ? "Partner schema migration 064 pending on connected database."
                  : "Real-time merchant count, WhatsApp onboarding, AI quota utilization, and 35% Sell Tech revenue share."}
              </p>
            </div>
            <Link
              href="/admin/ballx"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
            >
              Open Full Report
              <ArrowRight className="size-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <p className="text-xs text-muted-foreground">Merchants (Active/Total)</p>
                <p className="mt-1 text-xl font-bold">
                  {bx.activeMerchants} / {bx.totalMerchants}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">WhatsApp / Coexistence</p>
                <p className="mt-1 text-xl font-bold">
                  {bx.connectedWhatsapp} ({bx.coexistenceEnabled} coex)
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">AI Quota Used</p>
                <p className="mt-1 text-xl font-bold">
                  {bx.aiRepliesUsed.toLocaleString()} / {bx.aiRepliesLimit.toLocaleString()}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {bx.aiUtilizationPct}% utilized
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Est. Gross MRR (BRL)</p>
                <p className="mt-1 text-xl font-bold">
                  R$ {bx.estimatedGrossBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[11px] text-emerald-500 font-medium">
                  35% Sell Tech: R$ {bx.sellTechShare35Brl.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Webhook Reliability</p>
                <p className="mt-1 text-xl font-bold">{bx.webhookSuccessRatePct}%</p>
                <p className="text-[11px] text-muted-foreground">WatBot → BALLX hooks</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Message Volume (Last 30 Days)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.messageVolume}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v: string) => v.slice(5)}
                  tick={{ fontSize: 11 }}
                />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="inbound" name="Inbound" fill="#16A34A" stackId="a" />
                <Bar dataKey="outbound" name="Outbound" fill="#0EA5E9" stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active vs Suspended Accounts</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.charts.accountStatusBreakdown}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                >
                  <Cell fill="#16A34A" />
                  <Cell fill="#EF4444" />
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Workspace Registrations (Last 6 Months)</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.registrationTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="registrations" name="Workspaces" fill="#16A34A" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Platform Activity</CardTitle>
          </CardHeader>
          <CardContent>
            {data.recentActivity.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No administrative actions logged yet.
              </p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {data.recentActivity.map((log) => (
                  <li key={log.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {log.action}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {log.admin_email ?? "System"} · {log.target_type}
                        {log.target_id ? ` (${log.target_id.slice(0, 8)})` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {new Date(log.created_at).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
