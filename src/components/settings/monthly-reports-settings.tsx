"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Loader2,
  MailCheck,
  Save,
  Send,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SettingsPanelHead } from "./settings-panel-head";

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
] as const;

interface HistoryItem {
  id: string;
  report_month: string;
  recipient_email: string;
  is_test: boolean;
  status: "pending" | "sent" | "delivered" | "bounced" | "failed";
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
}

export function MonthlyReportsSettings() {
  const { canEditSettings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [effectiveRecipient, setEffectiveRecipient] = useState<string | null>(null);
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [resendConfigured, setResendConfigured] = useState(true);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reports/preferences", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load preferences");
      setEnabled(Boolean(body.preferences?.enabled ?? true));
      setRecipientEmail(body.preferences?.recipient_email ?? "");
      setEffectiveRecipient(body.preferences?.effective_recipient ?? null);
      setTimezone(body.preferences?.timezone ?? "Asia/Kolkata");
      setResendConfigured(Boolean(body.resendConfigured));
      setHistory(body.history ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canEditSettings) {
      void load();
    } else {
      setLoading(false);
    }
  }, [canEditSettings, load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/reports/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          recipient_email: recipientEmail.trim(),
          timezone,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to save preferences");
      toast.success("Monthly report preferences saved");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    try {
      const res = await fetch("/api/reports/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientEmail: recipientEmail.trim() || undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Test report failed");
      toast.success(`Test report sent to ${body.recipientEmail}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test report failed");
    } finally {
      setSendingTest(false);
    }
  };

  if (!canEditSettings) {
    return (
      <section className="max-w-2xl">
        <SettingsPanelHead
          title="Monthly business reports"
          description="Only workspace admins and owners can configure automated monthly report emails."
        />
      </section>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  const lastReport = history[0] ?? null;

  return (
    <section className="max-w-3xl space-y-6 animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="Monthly business reports"
        description="Automated summary of WhatsApp conversations, contacts, pipeline deals, broadcasts, automations, and AI activity sent on the 1st of every month at 9:00 AM."
      />

      {!resendConfigured ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Email delivery not configured</AlertTitle>
          <AlertDescription>
            Resend API credentials are not configured on this server yet. You
            can still save your reporting preferences here; delivery will begin
            once the platform administrator configures Resend.
          </AlertDescription>
        </Alert>
      ) : null}

      <form onSubmit={handleSave}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MailCheck className="size-4 text-primary" />
              Report Schedule &amp; Recipient
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/30 p-3.5">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Enable automated monthly reports
                </p>
                <p className="text-xs text-muted-foreground">
                  Delivered once per month on the 1st around 9:00 AM local time.
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="report-recipient">
                  Reporting Recipient Email
                </Label>
                <Input
                  id="report-recipient"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder={effectiveRecipient ?? "owner@company.com"}
                />
                <p className="text-xs text-muted-foreground">
                  Leave blank to send to the workspace owner (
                  {effectiveRecipient ?? "not set"}).
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="report-tz">Recipient Timezone</Label>
                <select
                  id="report-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Defaults to Asia/Kolkata if unset.
                </p>
              </div>
            </div>

            {lastReport ? (
              <div className="rounded-lg border border-border bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
                Last report ({lastReport.report_month}
                {lastReport.is_test ? ", test" : ""}):{" "}
                <strong className="text-foreground">{lastReport.status}</strong>{" "}
                to {lastReport.recipient_email}
                {lastReport.sent_at
                  ? ` on ${new Date(lastReport.sent_at).toLocaleString()}`
                  : ""}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2.5">
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                Save Preferences
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={sendingTest || !resendConfigured}
                onClick={handleSendTest}
              >
                {sendingTest ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
                Send Test Report
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Recent report delivery history */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Report Delivery History</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No monthly reports have been sent for this workspace yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-muted-foreground uppercase">
                  <tr>
                    <th className="py-2 pr-4">Period</th>
                    <th className="py-2 pr-4">Recipient</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Sent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4 font-mono">
                        {item.report_month}
                        {item.is_test ? (
                          <Badge variant="outline" className="ml-2 text-[10px]">
                            Test
                          </Badge>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-4">{item.recipient_email}</td>
                      <td className="py-2.5 pr-4">
                        <Badge
                          variant={
                            item.status === "failed" || item.status === "bounced"
                              ? "destructive"
                              : "default"
                          }
                        >
                          {item.status}
                        </Badge>
                        {item.error_message ? (
                          <span className="ml-2 text-destructive">
                            {item.error_message}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 text-muted-foreground">
                        {item.sent_at
                          ? new Date(item.sent_at).toLocaleString()
                          : new Date(item.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
