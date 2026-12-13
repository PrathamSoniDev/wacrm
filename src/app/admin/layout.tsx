import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getPlatformAdmin } from "@/lib/admin/auth";
import { AdminShell } from "@/components/admin/admin-shell";
import { BrandLogo } from "@/components/brand/brand-logo";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Platform Super Admin",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const adminCtx = await getPlatformAdmin();

  if (!adminCtx) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
        <Link href="/" className="mb-6">
          <BrandLogo size="md" showSubtitle />
        </Link>
        <div className="max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <ShieldAlert className="size-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-foreground">
            Super Admin Access Required
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your account does not have platform-level administrator privileges.
            Workspace owners and admins manage their team under the CRM
            dashboard.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              href="/dashboard"
              className={cn(buttonVariants({ variant: "default" }), "gap-2")}
            >
              <ArrowLeft className="size-4" />
              Return to CRM Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminShell adminEmail={adminCtx.email} adminRole={adminCtx.role}>
      {children}
    </AdminShell>
  );
}
