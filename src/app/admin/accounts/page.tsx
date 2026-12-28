"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, Loader2, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface AdminAccountRow {
  id: string;
  name: string;
  owner_name: string | null;
  owner_email: string | null;
  default_currency: string;
  status: "active" | "suspended";
  suspended_at: string | null;
  suspension_reason: string | null;
  subscription_plan?: string | null;
  subscription_status?: string | null;
  subscription_amount_inr?: number | null;
  subscription_ends_at?: string | null;
  razorpay_payment_id?: string | null;
  created_at: string;
  member_count: number;
  contact_count: number;
  conversation_count: number;
  whatsapp_status: string;
  last_activity_at: string;
}

interface AccountDetailPayload {
  account: AdminAccountRow;
  members: Array<{
    user_id: string;
    full_name: string;
    email: string;
    account_role: string;
    is_suspended: boolean;
  }>;
  whatsapp: {
    phone_number_id: string;
    waba_id: string | null;
    status: string;
    last_webhook_at: string | null;
  } | null;
  usage: {
    contacts: number;
    conversations: number;
    broadcasts: number;
    automations: number;
    deals: number;
  };
}

export default function AdminAccountsPage() {
  const [accounts, setAccounts] = useState<AdminAccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [detail, setDetail] = useState<AccountDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState<{
    account: AdminAccountRow;
    nextStatus: "active" | "suspended";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [updating, setUpdating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      const res = await fetch(`/api/admin/accounts?${params.toString()}`, {
        cache: "no-store",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load accounts");
      setAccounts(body.accounts ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load accounts");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/admin/accounts/${id}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load workspace");
      setDetail(body);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load workspace");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusChange = async () => {
    if (!confirmTarget) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/admin/accounts/${confirmTarget.account.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: confirmTarget.nextStatus,
          reason: reason.trim() || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Update failed");
      toast.success(
        confirmTarget.nextStatus === "suspended"
          ? "Workspace suspended"
          : "Workspace activated",
      );
      setConfirmTarget(null);
      setReason("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Workspaces</h1>
        <p className="text-sm text-muted-foreground">
          Monitor registered business accounts, usage counts, and account status.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by workspace name, owner email, or ID..."
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          {(["all", "active", "suspended"] as const).map((s) => (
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
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-14">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : accounts.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No workspaces match your filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3">Workspace</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">WhatsApp</th>
                    <th className="px-4 py-3">Usage</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {accounts.map((a) => (
                    <tr key={a.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{a.name}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {a.id.slice(0, 8)}… · {a.default_currency}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-foreground">{a.owner_name ?? "—"}</div>
                        <div className="text-xs text-muted-foreground">
                          {a.owner_email ?? "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={a.status === "suspended" ? "destructive" : "default"}
                        >
                          {a.status}
                        </Badge>
                        {a.subscription_plan ? (
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {a.subscription_plan} ·{" "}
                            {a.subscription_plan === "trial"
                              ? "Free"
                              : `₹${(a.subscription_amount_inr ?? (a.subscription_plan === "pro" ? 899 : 499)).toLocaleString("en-IN")}`}
                            {a.subscription_ends_at
                              ? ` (til ${new Date(a.subscription_ends_at).toLocaleDateString()})`
                              : ""}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{a.whatsapp_status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {a.member_count} users · {a.contact_count} contacts ·{" "}
                        {a.conversation_count} threads
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {new Date(a.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openDetail(a.id)}
                          >
                            <Eye className="size-3.5" />
                            Inspect
                          </Button>
                          {a.status === "active" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() =>
                                setConfirmTarget({ account: a, nextStatus: "suspended" })
                              }
                            >
                              <ShieldAlert className="size-3.5" />
                              Suspend
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setConfirmTarget({ account: a, nextStatus: "active" })
                              }
                            >
                              <ShieldCheck className="size-3.5" />
                              Restore
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Workspace Detail Dialog */}
      <Dialog
        open={Boolean(detail) || detailLoading}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{detail?.account.name ?? "Workspace Details"}</DialogTitle>
            <DialogDescription>
              Account ID: {detail?.account.id}
            </DialogDescription>
          </DialogHeader>
          {detailLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : detail ? (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-border p-3 text-xs">
                <div>Contacts: <strong>{detail.usage.contacts}</strong></div>
                <div>Conversations: <strong>{detail.usage.conversations}</strong></div>
                <div>Broadcasts: <strong>{detail.usage.broadcasts}</strong></div>
                <div>Automations/Flows: <strong>{detail.usage.automations}</strong></div>
                <div>Deals: <strong>{detail.usage.deals}</strong></div>
                <div>
                  WhatsApp:{" "}
                  <strong>{detail.whatsapp?.status ?? "not configured"}</strong>
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">
                  Assigned Members ({detail.members.length})
                </p>
                <ul className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-border p-2.5 text-xs">
                  {detail.members.map((m) => (
                    <li key={m.user_id} className="flex items-center justify-between">
                      <span className="truncate">
                        {m.full_name || m.email} ({m.email})
                      </span>
                      <Badge variant="outline">{m.account_role}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmTarget(null);
            setReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmTarget?.nextStatus === "suspended"
                ? "Suspend workspace?"
                : "Restore workspace?"}
            </DialogTitle>
            <DialogDescription>
              {confirmTarget?.nextStatus === "suspended"
                ? `Suspending "${confirmTarget.account.name}" blocks API and workspace access while preserving all customer data.`
                : `Restoring "${confirmTarget?.account.name}" re-enables workspace access immediately.`}
            </DialogDescription>
          </DialogHeader>
          {confirmTarget?.nextStatus === "suspended" ? (
            <div className="space-y-2">
              <Label htmlFor="suspend-reason">Reason (optional, logged)</Label>
              <Input
                id="suspend-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Policy review or billing hold"
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmTarget(null)}
              disabled={updating}
            >
              Cancel
            </Button>
            <Button
              variant={
                confirmTarget?.nextStatus === "suspended"
                  ? "destructive"
                  : "default"
              }
              onClick={handleStatusChange}
              disabled={updating}
            >
              {updating ? <Loader2 className="size-4 animate-spin" /> : null}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
