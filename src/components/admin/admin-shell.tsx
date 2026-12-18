"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Building2,
  FileBarChart,
  Globe,
  LayoutDashboard,
  MailCheck,
  Menu,
  PlugZap,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";
import type { PlatformAdminRole } from "@/lib/admin/auth";

const ADMIN_NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/accounts", label: "Workspaces", icon: Building2 },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/whatsapp", label: "WhatsApp Monitor", icon: PlugZap },
  { href: "/admin/analytics", label: "Analytics", icon: Activity },
  { href: "/admin/ballx", label: "BALLX Partner", icon: Globe },
  { href: "/admin/reports", label: "Monthly Reports", icon: MailCheck },
  { href: "/admin/settings", label: "Platform Settings", icon: Settings },
  { href: "/admin/logs", label: "Activity Logs", icon: ScrollText },
] as const;

export function AdminShell({
  adminEmail,
  adminRole,
  children,
}: {
  adminEmail: string | null;
  adminRole: PlatformAdminRole;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/admin";
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex h-dvh-safe overflow-hidden bg-background text-foreground">
      {/* Mobile backdrop */}
      {drawerOpen ? (
        <button
          type="button"
          aria-label="Close admin menu"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-30 bg-background/70 backdrop-blur-xs lg:hidden"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-card transition-transform duration-200 lg:static lg:translate-x-0",
          drawerOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
          <Link href="/admin" onClick={() => setDrawerOpen(false)}>
            <BrandLogo size="sm" showSubtitle />
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted lg:hidden"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="border-b border-border bg-primary/5 px-4 py-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <ShieldCheck className="size-3.5" />
            Platform Super Admin
          </div>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {adminEmail ?? "Authenticated Admin"} · {adminRole}
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Super Admin navigation">
          <ul className="flex flex-col gap-1">
            {ADMIN_NAV.map((item) => {
              const active =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <item.icon className="size-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-border p-3 space-y-2">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ArrowLeft className="size-3.5" />
            Back to Workspace CRM
          </Link>
          <div className="px-2 text-[10px] text-muted-foreground">
            <FileBarChart className="mr-1 inline size-3" />
            {BRAND.companyName}
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4 lg:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin menu"
              className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <span className="text-sm font-semibold text-foreground sm:text-base">
              WatBot Platform Administration
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ModeToggle />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
