import Link from "next/link";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { BrandLogo } from "@/components/brand/brand-logo";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowLeft, Home, MessageCircle } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-16 text-center">
      <Link href="/" className="mb-8">
        <BrandLogo size="lg" variant="full" />
      </Link>

      <div className="max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          Error 404
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you are looking for does not exist or may have been moved.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link href="/" className={cn(buttonVariants({ variant: "default" }), "gap-2")}>
            <Home className="size-4" />
            Back to Home
          </Link>
          <Link
            href="/dashboard"
            className={cn(buttonVariants({ variant: "outline" }), "gap-2")}
          >
            <ArrowLeft className="size-4" />
            Open Dashboard
          </Link>
        </div>

        <div className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
          Need help?{" "}
          <a
            href={getWhatsAppSupportUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <MessageCircle className="size-3.5" />
            Chat with WatBot Support
          </a>{" "}
          or email{" "}
          <a href={BRAND.emailHref} className="font-medium text-foreground hover:underline">
            {BRAND.email}
          </a>
        </div>
      </div>
    </div>
  );
}
