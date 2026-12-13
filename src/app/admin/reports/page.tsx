"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Loader2, MailCheck, RefreshCw, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

interface ReportHistoryItem {
  id: string;
  account_id: string;
  account_name: string;
  report_month: string;
  recipient_email: string;
  is_test: boolean;
  status: "pending" | "sent" | "delivered" | "bounced" | "failed";
  resend_message_id: string | null;
  error_message: string | null;
  attempt_count: number;
  sent_at: string | null;
  created_at: string;
}

interface AccountOption {
  id: string;
  name: string;
}

export default function AdminReportsPage() {
  const [history, setHistory] = useState<ReportHistoryItem[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [resendConfigured, setResendConfigured] = useState(true);
  const [resendFrom, setResendFrom] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [repRes, accRes] = await Promise.all([
        fetch(`/api/admin/reports?status=${encodeURIComponent(statusFilter)}`, {
          cache: "no-store",
        }),
        fetch("/api/admin/accounts", { cache: "no-store" }),
      ]);
      const repBody = await repRes.json();
      const accBody = await accRes.json();
      if (!repRes.ok) throw new Error(repBody.error || "Failed to load reports");
      setHistory(repBody.history ?? []);
      setResendConfigured(Boolean(repBody.resend?.configured));
      setResendFrom(repBody.resend?.fromEmail ?? null);
      const list = (accBody.accounts ?? []) as AccountOption[];
      setAccounts(list);
      if (list.length > 0 && !selectedAccountId) {
        setSelectedAccountId(list[0].id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, selectedAccountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleManualSend = async (isTest: boolean) => {
    if (!selectedAccountId) return;
    setSending(true);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: selectedAccountId, isTest }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Send failed");
      if (body.skippedDuplicate) {
        toast.info("Scheduled report already sent for this month (idempotent skip).");
      } else {
        toast.success(`Report ${isTest ? "(test) " : ""}sent to ${body.recipientEmail}`);
      }
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send report");
    } finally {
      setSending(false);
    }
  };

  const handleRetry = async (id: string) => {
    setRetryingId(id);
    try {
      const res = await fetch(`/api/admin/reports/${id}/retry`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Retry failed");
      toast.success(`Retried report sent to ${body.recipientEmail}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Monthly Reports &amp; Resend Delivery
          </h1>
          <p className="text-sm text-muted-foreground">
            Inspect automated monthly business report deliveries, trigger manual
            sends, and retry failures.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {!resendConfigured ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Resend is not configured</AlertTitle>
          <AlertDescription>
            Set server environment variables <code>RESEND_API_KEY</code> and{" "}
            <code>RESEND_FROM_EMAIL</code> to enable automated monthly report
            delivery. The CRM continues operating normally.
          </AlertDescription>
        </Alert>
      ) : (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
          <MailCheck className="mr-1.5 inline size-4" />
          Resend connected · Sender: <strong>{resendFrom}</strong>
        </div>
      )}

      {/* Manual dispatch card */}
      <Card>
        <CardHeader>
          <CardTitle>Manual Report Dispatch</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="h-9 flex-1 rounded-lg border border-border bg-muted px-3 text-sm text-foreground"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={!selectedAccountId || sending}
              onClick={() => handleManualSend(true)}
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Send Test
            </Button>
            <Button
              disabled={!selectedAccountId || sending}
              onClick={() => handleManualSend(false)}
            >
              Send Monthly Report
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {(["all", "sent", "delivered", "failed", "bounced"] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={statusFilter === s ? "default" : "outline"}
            onClick={() => setStatusFilter(s)}
            className="capitalize"
          >
            {s}
          </Button>
        ))}
      </div>

      {/* Delivery history */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-14">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : history.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No report deliveries recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3">Workspace</th>
                    <th className="px-4 py-3">Month</th>
                    <th className="px-4 py-3">Recipient</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Resend ID / Error</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium">
                        {item.account_name}
                        {item.is_test ? (
                          <Badge variant="outline" className="ml-2 text-[10px]">
                            Test
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {item.report_month}
                      </td>
                      <td className="px-4 py-3 text-xs">{item.recipient_email}</td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            item.status === "failed" || item.status === "bounced"
                              ? "destructive"
                              : "default"
                          }
                        >
                          {item.status} (try {item.attempt_count})
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {item.error_message ? (
                          <span className="text-destructive">
                            {item.error_message}
                          </span>
                        ) : (
                          <span className="font-mono">
                            {item.resend_message_id ?? "—"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.status === "failed" || item.status === "bounced" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={retryingId === item.id}
                            onClick={() => handleRetry(item.id)}
                          >
                            {retryingId === item.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="size-3.5" />
                            )}
                            Retry
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
