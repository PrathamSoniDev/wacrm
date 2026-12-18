import Link from "next/link";
import { Globe, Mail, MessageCircle, Phone } from "lucide-react";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { BrandLogo } from "@/components/brand/brand-logo";

export function MarketingFooter() {
  return (
    <footer
      data-wb-footer
      className="wb-safe-bottom wb-safe-x border-t border-border/80 bg-card/55 backdrop-blur-xl"
    >
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand column */}
          <div className="space-y-4 min-w-0">
            <BrandLogo size="md" variant="full" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              {BRAND.category}. Built on the official WhatsApp Business Cloud
              API to unify customer conversations, sales pipelines, broadcasts,
              and automation.
            </p>
            <p className="text-xs font-medium text-foreground">
              Company: {BRAND.companyName} · Serving teams in India, Brazil, and globally
            </p>
          </div>

          {/* Product links */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Product
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link href="/#features" className="hover:text-foreground">
                  Features
                </Link>
              </li>
              <li>
                <Link href="/#how-it-works" className="hover:text-foreground">
                  How It Works
                </Link>
              </li>
              <li>
                <Link href="/#solutions" className="hover:text-foreground">
                  Business Solutions
                </Link>
              </li>
              <li>
                <Link href="/#security" className="hover:text-foreground">
                  Security
                </Link>
              </li>
              <li>
                <Link href="/#faq" className="hover:text-foreground">
                  FAQ
                </Link>
              </li>
            </ul>
          </div>

          {/* Company & Legal */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Company &amp; Legal
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link href="/about" className="hover:text-foreground">
                  About WatBot
                </Link>
              </li>
              <li>
                <Link href="/support" className="hover:text-foreground">
                  Customer Support
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-foreground">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-foreground">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-foreground">
                  Sign In
                </Link>
              </li>
            </ul>
          </div>

          {/* Official Contact */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Developer &amp; Support
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              <li>
                <a
                  href={BRAND.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 hover:text-foreground"
                >
                  <Globe className="size-4 shrink-0 text-primary" />
                  <span className="truncate">selltechindproductions.in</span>
                </a>
              </li>
              <li>
                <a
                  href={BRAND.emailHref}
                  className="inline-flex items-center gap-2 hover:text-foreground"
                >
                  <Mail className="size-4 shrink-0 text-primary" />
                  <span className="break-all">{BRAND.email}</span>
                </a>
              </li>
              <li>
                <a
                  href={BRAND.phoneHref}
                  className="inline-flex items-center gap-2 hover:text-foreground"
                >
                  <Phone className="size-4 shrink-0 text-primary" />
                  <span>{BRAND.phoneDisplay}</span>
                </a>
              </li>
              <li>
                <a
                  href={getWhatsAppSupportUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
                >
                  <MessageCircle className="size-4 shrink-0" />
                  <span>WhatsApp Support Chat</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row">
          <p>{BRAND.copyright}</p>
          <p>
            Official Website:{" "}
            <a
              href={BRAND.website}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground hover:underline"
            >
              {BRAND.website}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
