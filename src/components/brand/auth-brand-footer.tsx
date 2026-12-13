import Link from "next/link";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { Globe, Mail, MessageCircle, Phone } from "lucide-react";

/**
 * Compact official developer & support footer for auth, join, and workspace shells.
 */
export function BrandSupportFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className="mt-6 w-full max-w-md text-center text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
        <a
          href={BRAND.website}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
        >
          <Globe className="size-3.5" />
          {BRAND.companyName}
        </a>
        <a
          href={BRAND.emailHref}
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
        >
          <Mail className="size-3.5" />
          {BRAND.email}
        </a>
        <a
          href={BRAND.phoneHref}
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
        >
          <Phone className="size-3.5" />
          {BRAND.phoneDisplay}
        </a>
        <a
          href={getWhatsAppSupportUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <MessageCircle className="size-3.5" />
          WhatsApp Support
        </a>
      </div>
      {!compact ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted-foreground/80">
          <Link href="/" className="hover:text-foreground">
            Home
          </Link>
          <span>·</span>
          <Link href="/support" className="hover:text-foreground">
            Support
          </Link>
          <span>·</span>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <span>·</span>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
        </div>
      ) : null}
      <p className="mt-2 text-[11px] text-muted-foreground/75">
        {BRAND.copyright}
      </p>
    </footer>
  );
}
