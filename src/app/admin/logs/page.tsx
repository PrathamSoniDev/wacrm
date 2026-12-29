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
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface AuditLogRow {
  id: string;
  category?: string;
  admin_user_id: string | null;
  admin_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

const CATEGORIES = [
  { key: "all", label: "All Events" },
  { key: "partner", label: "Partner" },
  { key: "ai", label: "AI & Tools" },
  { key: "admin", label: "Admin" },
  { key: "subscription", label: "Billing" },
  { key: "whatsapp", label: "WhatsApp" },
] as const;

function badgeClass(category?: string): string {
  switch (category) {
    case "partner":
      return "border-amber-500/40 text-amber-400";
    case "ai":
      return "border-purple-500/40 text-purple-400";
    case "subscription":
      return "border-emerald-500/40 text-emerald-500";
    case "whatsapp":
      return "border-sky-500/40 text-sky-400";
    default:
      return "border-border text-foreground";
  }
}

export default function AdminLogsPage() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [category, setCategory] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        range: String(range),
        category,
      });
      if (search) params.set("search", search);
      const res = await fetch(`/api/admin/logs?${params.toString()}`, {
        cache: "no-store",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load logs");
      setLogs(body.logs ?? []);
      setTotal(body.total ?? 0);
      setCounts(body.countsByCategory ?? {});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load logs");
    } finally {
      setLoading(false);
    }
  }, [range, category, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const csvUrl = (() => {
    const params = new URLSearchParams({
      range: String(range),
      category,
      format: "csv",
    });
    if (search) params.set("search", search);
    return `/api/admin/logs?${params.toString()}`;
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Platform Activity &amp; Audit Monitor
          </h1>
          <p className="text-sm text-muted-foreground">
            Unified immutable monitor of Admin, Partner, AI/Tool, Billing, and
            WhatsApp actions across the entire WatBot platform.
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
              {d}d
            </Button>
          ))}
          <a
            href={csvUrl}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "gap-1.5",
            )}
          >
            <Download className="size-3.5" />
            Export CSV
          </a>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Category KPI pills */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {CATEGORIES.map((c) => {
          const active = category === c.key;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              className={cn(
                "rounded-xl border p-3 text-left transition-colors",
                active
                  ? "border-primary bg-primary/10"
                  : "border-border bg-card hover:bg-muted/40",
              )}
            >
              <p className="text-[11px] font-medium text-muted-foreground">
                {c.label}
              </p>
              <p className="mt-1 text-xl font-bold text-foreground">
                {counts[c.key] ?? 0}
              </p>
            </button>
          );
        })}
      </div>

      {/* Search bar */}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(searchInput.trim());
        }}
      >
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search action, actor, target, tool name, or metadata…"
            className="h-9 pl-8 text-xs"
          />
        </div>
        <Button type="submit" size="sm" variant="outline">
          Filter
        </Button>
        {search ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearchInput("");
              setSearch("");
            }}
          >
            Clear
          </Button>
        ) : null}
        <Badge variant="outline" className="ml-auto text-xs">
          {total} matching
        </Badge>
      </form>

      <Card>
        <CardContent className="p-0">
          {loading && logs.length === 0 ? (
            <div className="flex items-center justify-center py-14">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : logs.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <ScrollText className="size-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                No audit events match this filter in the last {range} days.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Summary</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {logs.map((log) => {
                    const isOpen = expandedId === log.id;
                    const summary =
                      typeof log.metadata?.summary === "string"
                        ? log.metadata.summary
                        : typeof log.metadata?.tool_name === "string"
                          ? `Tool: ${log.metadata.tool_name}`
                          : "—";
                    return (
                      <tr key={log.id} className="align-top hover:bg-muted/20">
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                          {log.admin_email ?? log.admin_user_id ?? "system"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge
                            variant="outline"
                            className={cn("font-mono text-[11px]", badgeClass(log.category))}
                          >
                            {log.action}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                          {log.target_type}
                          {log.target_id ? `:${log.target_id.slice(0, 14)}` : ""}
                        </td>
                        <td className="min-w-[200px] px-4 py-3">
                          <div>{summary}</div>
                          {isOpen ? (
                            <pre className="mt-2 max-h-52 overflow-auto rounded-md border border-border bg-muted/40 p-2 font-mono text-[10px] text-muted-foreground">
                              {JSON.stringify(log.metadata ?? {}, null, 2)}
                            </pre>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => setExpandedId(isOpen ? null : log.id)}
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
    </div>
  );
}
