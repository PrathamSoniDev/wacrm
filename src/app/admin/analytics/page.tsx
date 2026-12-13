"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Platform Analytics
          </h1>
          <p className="text-sm text-muted-foreground">
            Daily &amp; monthly message volume, broadcasts, automations, AI
            usage, and webhook reliability.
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
            Export CSV
          </a>
        </div>
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card size="sm">
              <CardContent className="pt-2">
                <p className="text-xs text-muted-foreground">Broadcasts</p>
                <p className="mt-1 text-2xl font-bold">
                  {data.broadcastStats.total}
                </p>
                <p className="text-xs text-muted-foreground">
                  {data.broadcastStats.deliveredMessages} delivered ·{" "}
                  {data.broadcastStats.readMessages} read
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
                  {data.executionStats.automationFailed +
                    data.executionStats.flowFailed}{" "}
                  failed runs
                </p>
              </CardContent>
            </Card>
            <Card size="sm">
              <CardContent className="pt-2">
                <p className="text-xs text-muted-foreground">AI Calls</p>
                <p className="mt-1 text-2xl font-bold">{data.aiStats.calls}</p>
                <p className="text-xs text-muted-foreground">
                  {data.aiStats.totalTokens.toLocaleString()} total tokens
                </p>
              </CardContent>
            </Card>
            <Card size="sm">
              <CardContent className="pt-2">
                <p className="text-xs text-muted-foreground">Public API Keys</p>
                <p className="mt-1 text-2xl font-bold">
                  {data.apiStats.activeKeys}
                </p>
                <p className="text-xs text-muted-foreground">
                  {data.apiStats.usedInWindow} active in window
                </p>
              </CardContent>
            </Card>
          </div>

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
