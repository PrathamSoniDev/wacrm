"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/brand/brand-logo";
import { buttonVariants } from "@/components/ui/button";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/#home", key: "home" },
  { href: "/#features", key: "features" },
  { href: "/#how-it-works", key: "howItWorks" },
  { href: "/#solutions", key: "solutions" },
  { href: "/#pricing", key: "pricing" },
  { href: "/#contact", key: "contact" },
] as const;

export function MarketingNavbar({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const t = useTranslations("Marketing.nav");
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        toggleBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <header
      data-wb-navbar
      data-wb-hero-nav
      className="wb-nav-header wb-safe-top wb-safe-x sticky top-0 z-40 border-b border-border/80 bg-background/75 backdrop-blur-md"
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="min-w-0 shrink"
          onClick={() => setMobileOpen(false)}
        >
          <BrandLogo size="md" showSubtitle />
        </Link>

        {/* Desktop navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-5 md:flex lg:gap-6"
        >
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {t(item.key)}
            </Link>
          ))}
        </nav>

        {/* Right actions */}
        <div className="hidden items-center gap-2 md:flex">
          <LanguageToggle />
          <ModeToggle />
          {isAuthenticated ? (
            <Link
              href="/dashboard"
              className={cn(buttonVariants({ variant: "default", size: "lg" }))}
            >
              {t("openDashboard")}
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className={cn(buttonVariants({ variant: "ghost", size: "lg" }))}
              >
                {t("login")}
              </Link>
              <Link
                href="/signup"
                className={cn(buttonVariants({ variant: "default", size: "lg" }))}
              >
                {t("getStarted")}
              </Link>
            </>
          )}
        </div>

        {/* Mobile controls */}
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          <LanguageToggle />
          <ModeToggle />
          <button
            ref={toggleBtnRef}
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={
              mobileOpen ? "Close navigation menu" : "Open navigation menu"
            }
            aria-expanded={mobileOpen}
            aria-controls="wb-mobile-nav-drawer"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {/* Mobile backdrop & drawer */}
      {mobileOpen ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => {
              setMobileOpen(false);
              toggleBtnRef.current?.focus();
            }}
            className="fixed inset-x-0 bottom-0 top-16 z-30 bg-background/60 backdrop-blur-xs md:hidden"
          />
          <div
            id="wb-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            className="wb-safe-bottom relative z-40 border-t border-border bg-card px-4 py-4 shadow-lg md:hidden"
          >
            <nav
              aria-label="Mobile navigation"
              className="flex flex-col gap-1"
            >
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-11 items-center rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {t(item.key)}
                </Link>
              ))}
            </nav>
            <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
              {isAuthenticated ? (
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    buttonVariants({ variant: "default", size: "lg" }),
                    "min-h-11 w-full",
                  )}
                >
                  {t("openDashboard")}
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "lg" }),
                      "min-h-11 w-full",
                    )}
                  >
                    {t("login")}
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      buttonVariants({ variant: "default", size: "lg" }),
                      "min-h-11 w-full",
                    )}
                  >
                    {t("getStarted")}
                  </Link>
                </>
              )}
            </div>
          </div>
        </>
      ) : null}
    </header>
  );
}
