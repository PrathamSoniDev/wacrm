"use client";

import { useEffect } from "react";
import Link from "next/link";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Home, MessageCircle, RotateCcw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[WatBot] unhandled route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-16 text-center">
      <Link href="/" className="mb-8">
        <BrandLogo size="lg" variant="full" />
      </Link>

      <div className="max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-destructive">
          Application Error
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          An unexpected error occurred while rendering this page. You can retry
          or contact {BRAND.companyName} support if the issue persists.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button onClick={reset} className="gap-2">
            <RotateCcw className="size-4" />
            Try Again
          </Button>
          <Link
            href="/"
            className={cn(buttonVariants({ variant: "outline" }), "gap-2")}
          >
            <Home className="size-4" />
            Home
          </Link>
        </div>

        <div className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
          <a
            href={getWhatsAppSupportUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <MessageCircle className="size-3.5" />
            {BRAND.phoneDisplay}
          </a>{" "}
          ·{" "}
          <a href={BRAND.emailHref} className="font-medium text-foreground hover:underline">
            {BRAND.email}
          </a>
        </div>
      </div>
    </div>
  );
}
