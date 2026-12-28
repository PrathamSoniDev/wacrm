"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface PartnerAuditLogRow {
  id: string;
  admin_user_id: string | null;
  admin_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

const ACTION_CATEGORIES = [
  { value: "", label: "All Actions" },
  { value: "partner.merchant", label: "Merchant Lifecycle" },
  { value: "partner.whatsapp", label: "WhatsApp" },
  { value: "partner.ai", label: "AI & Drafts" },
  { value: "partner.ai_config", label: "AI Configuration" },
  { value: "partner.ai_credits", label: "AI Credits" },
  { value: "partner.message", label: "Messaging" },
  { value: "partner.knowledge", label: "Knowledge Base" },
  { value: "partner.webchat", label: "Webchat" },
  { value: "partner.widget", label: "External Widget" },
  { value: "partner.settings", label: "Settings" },
  { value: "partner.data", label: "Data Export" },
  { value: "partner.broadcast", label: "Broadcasts" },
  { value: "partner.template", label: "Templates" },
  { value: "partner.lead", label: "Leads" },
  { value: "partner.deal", label: "Deals" },
  { value: "partner.automation", label: "Automations" },
] as const;

function actionBadgeTone(action: string): string {
  if (action.includes("whatsapp")) return "border-emerald-500/40 text-emerald-500";
  if (action.includes("ai")) return "border-purple-500/40 text-purple-400";
  if (action.includes("merchant") || action.includes("plan") || action.includes("status")) {
    return "border-amber-500/40 text-amber-400";
  }
  if (action.includes("message") || action.includes("webchat")) {
    return "border-sky-500/40 text-sky-400";
  }
  return "border-border text-foreground";
}

export function PartnerAuditLogsCard({ range }: { range: 7 | 30 | 90 }) {
  const [logs, setLogs] = useState<PartnerAuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [availableMerchants, setAvailableMerchants] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("");
  const [merchantFilter, setMerchantFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ range: String(range) });
      if (actionFilter) params.set("action", actionFilter);
      if (merchantFilter) params.set("merchant", merchantFilter);
      if (appliedSearch) params.set("search", appliedSearch);

      const res = await fetch(`/api/admin/ballx/audit-logs?${params.toString()}`, {
        cache: "no-store",
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || "Failed to load partner audit logs");
      }
      setLogs(body.logs ?? []);
      setTotal(body.total ?? 0);
      setAvailableMerchants(body.availableMerchants ?? []);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load partner audit logs",
      );
    } finally {
      setLoading(false);
    }
  }, [range, actionFilter, merchantFilter, appliedSearch]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const csvUrl = (() => {
    const params = new URLSearchParams({ range: String(range), format: "csv" });
    if (actionFilter) params.set("action", actionFilter);
    if (merchantFilter) params.set("merchant", merchantFilter);
    if (appliedSearch) params.set("search", appliedSearch);
    return `/api/admin/ballx/audit-logs?${params.toString()}`;
  })();

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="size-4 text-primary" />
            Partner Audit Logs
          </CardTitle>
          <Badge variant="outline">{total} events</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={csvUrl}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "gap-1.5",
            )}
          >
            <Download className="size-3.5" />
            Export Audit CSV
          </a>
          <Button
            variant="outline"
            size="sm"
            onClick={loadLogs}
            disabled={loading}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Filters */}
        <form
          className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
          }}
        >
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search action, merchant, summary, or path…"
              className="h-9 pl-8 text-xs"
            />
          </div>

          <select
            aria-label="Filter by action category"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            {ACTION_CATEGORIES.map((c) => (
              <option key={c.value || "all"} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by merchant"
            value={merchantFilter}
            onChange={(e) => setMerchantFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">All Merchants</option>
            {availableMerchants.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </form>

        {/* Table */}
        {loading && logs.length === 0 ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="size-5 animate-spin text-primary" />
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <ScrollText className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              No partner audit events match this filter in the last {range} days.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-muted-foreground uppercase">
                <tr>
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Partner / Actor</th>
                  <th className="py-2 pr-3">Merchant</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">HTTP</th>
                  <th className="py-2 pr-3">Summary</th>
                  <th className="py-2 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => {
                  const meta = log.metadata ?? {};
                  const merchantId =
                    typeof meta.external_merchant_id === "string" &&
                    meta.external_merchant_id
                      ? meta.external_merchant_id
                      : (log.target_id ?? "—");
                  const method =
                    typeof meta.method === "string" ? meta.method : "";
                  const statusCode =
                    typeof meta.status_code === "number"
                      ? meta.status_code
                      : 200;
                  const summary =
                    typeof meta.summary === "string" && meta.summary
                      ? meta.summary
                      : typeof meta.path === "string"
                        ? meta.path
                        : "—";
                  const isOpen = expandedId === log.id;

                  return (
                    <tr key={log.id} className="align-top hover:bg-muted/20">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px]">
                        {log.admin_email ?? "partner"}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px]">
                        {merchantId}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3">
                        <Badge
                          variant="outline"
                          className={cn("font-mono text-[11px]", actionBadgeTone(log.action))}
                        >
                          {log.action}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3">
                        <Badge
                          variant={statusCode >= 400 ? "destructive" : "outline"}
                          className="font-mono text-[10px]"
                        >
                          {method ? `${method} ` : ""}
                          {statusCode}
                        </Badge>
                      </td>
                      <td className="min-w-[200px] py-2.5 pr-3">
                        <div>{summary}</div>
                        {isOpen ? (
                          <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-border bg-muted/40 p-2 font-mono text-[10px] text-muted-foreground">
                            {JSON.stringify(meta, null, 2)}
                          </pre>
                        ) : null}
                      </td>
                      <td className="py-2.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1 px-2 text-[11px]"
                          onClick={() =>
                            setExpandedId(isOpen ? null : log.id)
                          }
                        >
                          {isOpen ? (
                            <>
                              Hide <ChevronDown className="size-3" />
                            </>
                          ) : (
                            <>
                              JSON <ChevronRight className="size-3" />
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
