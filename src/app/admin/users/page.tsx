"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Search, Shield, UserCheck, UserX } from "lucide-react";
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

interface AdminUserRow {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  account_id: string | null;
  account_name: string | null;
  account_status: string;
  account_role: string | null;
  is_suspended: boolean;
  platform_role: string | null;
  created_at: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [confirmUser, setConfirmUser] = useState<{
    user: AdminUserRow;
    action: "suspend" | "reactivate";
  } | null>(null);
  const [roleTarget, setRoleTarget] = useState<{
    user: AdminUserRow;
    nextRole: "super_admin" | "support_admin" | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      const res = await fetch(`/api/admin/users?${params.toString()}`, {
        cache: "no-store",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load users");
      setUsers(body.users ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleSuspend = async () => {
    if (!confirmUser) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/users/${confirmUser.user.user_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: confirmUser.action }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Action failed");
      toast.success(
        confirmUser.action === "suspend"
          ? "User suspended"
          : "User reactivated",
      );
      setConfirmUser(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleUpdate = async () => {
    if (!roleTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/users/${roleTarget.user.user_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_platform_role",
          platformRole: roleTarget.nextRole,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Role update failed");
      toast.success("Platform admin role updated");
      setRoleTarget(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Role update failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Platform Users</h1>
        <p className="text-sm text-muted-foreground">
          Inspect registered users, workspace assignments, suspension state, and
          platform-level admin privileges.
        </p>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search users by name, email, or workspace..."
          className="pl-9"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-14">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : users.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No users found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Workspace</th>
                    <th className="px-4 py-3">Workspace Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Platform Admin</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {u.full_name || "Unnamed"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {u.email}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-foreground">
                          {u.account_name ?? "—"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {u.account_status}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{u.account_role ?? "—"}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={u.is_suspended ? "destructive" : "default"}
                        >
                          {u.is_suspended ? "suspended" : "active"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {u.platform_role ? (
                          <Badge variant="secondary">{u.platform_role}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {u.is_suspended ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setConfirmUser({ user: u, action: "reactivate" })
                              }
                            >
                              <UserCheck className="size-3.5" />
                              Reactivate
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() =>
                                setConfirmUser({ user: u, action: "suspend" })
                              }
                            >
                              <UserX className="size-3.5" />
                              Suspend
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setRoleTarget({
                                user: u,
                                nextRole: u.platform_role
                                  ? null
                                  : "support_admin",
                              })
                            }
                          >
                            <Shield className="size-3.5" />
                            {u.platform_role ? "Manage Admin" : "Grant Admin"}
                          </Button>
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

      {/* Suspend / Reactivate confirmation */}
      <Dialog
        open={Boolean(confirmUser)}
        onOpenChange={(open) => {
          if (!open) setConfirmUser(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmUser?.action === "suspend"
                ? "Suspend user?"
                : "Reactivate user?"}
            </DialogTitle>
            <DialogDescription>
              {confirmUser?.action === "suspend"
                ? `${confirmUser.user.email} will be blocked from authenticated CRM and API access.`
                : `${confirmUser?.user.email} will regain workspace access.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmUser(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              variant={confirmUser?.action === "suspend" ? "destructive" : "default"}
              onClick={handleToggleSuspend}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Platform Admin role dialog */}
      <Dialog
        open={Boolean(roleTarget)}
        onOpenChange={(open) => {
          if (!open) setRoleTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Platform Admin Permissions</DialogTitle>
            <DialogDescription>
              Update platform-level access for {roleTarget?.user.email}.
            </DialogDescription>
          </DialogHeader>
          {roleTarget ? (
            <div className="space-y-3">
              <select
                value={roleTarget.nextRole ?? "none"}
                onChange={(e) => {
                  const val = e.target.value;
                  setRoleTarget({
                    ...roleTarget,
                    nextRole:
                      val === "super_admin" || val === "support_admin"
                        ? val
                        : null,
                  });
                }}
                className="h-9 w-full rounded-lg border border-border bg-muted px-3 text-sm text-foreground"
              >
                <option value="none">No Platform Admin Access</option>
                <option value="support_admin">Support Admin (Read-only)</option>
                <option value="super_admin">Super Admin (Full Control)</option>
              </select>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRoleTarget(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button onClick={handleRoleUpdate} disabled={submitting}>
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              Save Role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
