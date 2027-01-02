import Link from "next/link";
import { Globe, Mail, MessageCircle, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { BrandLogo } from "@/components/brand/brand-logo";

export async function MarketingFooter() {
  const t = await getTranslations("Marketing.footer");

  return (
    <footer
      data-wb-footer
      className="wb-safe-bottom wb-safe-x border-t border-border/80 bg-card/55 backdrop-blur-xl"
    >
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand column */}
          <div className="min-w-0 space-y-4">
            <BrandLogo size="md" variant="full" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              {BRAND.category}. {t("tagline")}
            </p>
            <p className="text-xs font-medium text-foreground">
              {t("companyLine", { company: BRAND.companyName })}
            </p>
          </div>

          {/* Product links */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              {t("product")}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link href="/#features" className="hover:text-foreground">
                  {t("features")}
                </Link>
              </li>
              <li>
                <Link href="/#how-it-works" className="hover:text-foreground">
                  {t("howItWorks")}
                </Link>
              </li>
              <li>
                <Link href="/#solutions" className="hover:text-foreground">
                  {t("solutions")}
                </Link>
              </li>
              <li>
                <Link href="/#security" className="hover:text-foreground">
                  {t("security")}
                </Link>
              </li>
              <li>
                <Link href="/#faq" className="hover:text-foreground">
                  {t("faq")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Company & Legal */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              {t("companyLegal")}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link href="/about" className="hover:text-foreground">
                  {t("about")}
                </Link>
              </li>
              <li>
                <Link href="/support" className="hover:text-foreground">
                  {t("support")}
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-foreground">
                  {t("privacy")}
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-foreground">
                  {t("terms")}
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-foreground">
                  {t("signIn")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Official Contact */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              {t("developerSupport")}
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
                  <span>{t("whatsappSupport")}</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Listings & Official Partnerships */}
        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-border/70 pt-6 sm:flex-row">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("listingsPartnerships")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-end">
            {/* BALLX Official Collaboration Badge */}
            <a
              href="https://ballx.store/"
              target="_blank"
              rel="noopener"
              aria-label={t("ballxPartnerAria")}
              className="inline-flex h-10 shrink-0 items-center gap-2.5 rounded-lg border border-border/80 bg-background/70 px-3.5 transition-colors hover:border-amber-400/60 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="size-6 shrink-0"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="10.5"
                  fill="#F5B800"
                  stroke="#111827"
                  strokeWidth="1.5"
                />
                <polygon
                  points="12,7.2 16.5,10.5 14.8,15.8 9.2,15.8 7.5,10.5"
                  fill="#111827"
                />
                <line x1="12" y1="7.2" x2="12" y2="1.7" stroke="#111827" strokeWidth="1.4" />
                <line x1="16.5" y1="10.5" x2="21.9" y2="8.8" stroke="#111827" strokeWidth="1.4" />
                <line x1="14.8" y1="15.8" x2="18.2" y2="20.4" stroke="#111827" strokeWidth="1.4" />
                <line x1="9.2" y1="15.8" x2="5.8" y2="20.4" stroke="#111827" strokeWidth="1.4" />
                <line x1="7.5" y1="10.5" x2="2.1" y2="8.8" stroke="#111827" strokeWidth="1.4" />
              </svg>
              <span className="leading-none">
                <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  {t("officialPartnerBrazil")}
                </span>
                <span className="mt-0.5 block text-xs font-bold tracking-tight text-foreground">
                  BALLX{" "}
                  <span className="font-normal text-muted-foreground">
                    · ballx.store
                  </span>
                </span>
              </span>
            </a>

            {/* BacklinkLog Listing Badge */}
            <a
              href="https://backlinklog.com/listing/watbot.selltechindproductions.in?utm_source=backlinklog&utm_medium=badge"
              target="_blank"
              rel="noopener"
              className="inline-flex shrink-0 items-center rounded-md transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://backlinklog.com/badge/watbot.selltechindproductions.in.svg"
                alt="Listed on BacklinkLog"
                width={160}
                height={40}
                loading="lazy"
                decoding="async"
                className="h-10 w-[160px] rounded-md"
              />
            </a>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row">
          <p>{BRAND.copyright}</p>
          <p>
            {t("officialWebsite")}{" "}
            <a
              href={BRAND.website}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground hover:underline"
            >
              {BRAND.companyName}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
