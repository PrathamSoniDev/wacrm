"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, PlugZap, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface IntegrationRow {
  id: string;
  account_id: string;
  account_name: string;
  account_status: string;
  phone_number_id: string;
  waba_id: string | null;
  status: string;
  connected_at: string | null;
  registered_at: string | null;
  subscribed_apps_at: string | null;
  last_registration_error: string | null;
  last_webhook_at: string | null;
  last_webhook_error: string | null;
  last_message_at: string | null;
}

export default function AdminWhatsappMonitorPage() {
  const [items, setItems] = useState<IntegrationRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/whatsapp", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load integrations");
      setItems(body.integrations ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            WhatsApp Integration Monitor
          </h1>
          <p className="text-sm text-muted-foreground">
            Connection health, WABA &amp; Phone Number IDs, and webhook activity
            (access tokens and verify tokens are never exposed).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-14">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <PlugZap className="size-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                No WhatsApp Business integrations registered yet.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3">Workspace</th>
                    <th className="px-4 py-3">Phone Number ID / WABA</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Last Webhook</th>
                    <th className="px-4 py-3">Last Message</th>
                    <th className="px-4 py-3">Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {row.account_name}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Account {row.account_status}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <div>PN: {row.phone_number_id}</div>
                        <div className="text-muted-foreground">
                          WABA: {row.waba_id ?? "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            row.status === "connected" ? "default" : "outline"
                          }
                        >
                          {row.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.last_webhook_at
                          ? new Date(row.last_webhook_at).toLocaleString()
                          : "No webhook recorded"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.last_message_at
                          ? new Date(row.last_message_at).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {row.last_registration_error || row.last_webhook_error ? (
                          <span className="inline-flex items-center gap-1 text-destructive">
                            <ShieldAlert className="size-3.5 shrink-0" />
                            {row.last_registration_error ||
                              row.last_webhook_error}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">None</span>
                        )}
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
