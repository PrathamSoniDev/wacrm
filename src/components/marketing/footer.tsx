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

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row">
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
