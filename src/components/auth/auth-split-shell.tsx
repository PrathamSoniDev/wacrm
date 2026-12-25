"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  MessageSquare,
  Sparkles,
  Workflow,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { BrandSupportFooter } from "@/components/brand/auth-brand-footer";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { cn } from "@/lib/utils";

interface PromoSlide {
  eyebrow: string;
  title: string;
  description: string;
  metricLabel: string;
  metricValue: string;
  previewItems: string[];
}

const SLIDE_ICONS = [Sparkles, MessageSquare, Bot, Code2, Workflow] as const;

export function AuthSplitShell({
  children,
  topSlot,
}: {
  children: ReactNode;
  topSlot?: ReactNode;
}) {
  const t = useTranslations("AuthPromo");
  const slides = (t.raw("slides") as PromoSlide[]) ?? [];
  const slideCount = slides.length || 1;
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || slideCount <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActive((prev) => (prev + 1) % slideCount);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused, slideCount]);

  const currentSlide = slides[active] ?? slides[0];
  const SlideIcon = SLIDE_ICONS[active % SLIDE_ICONS.length];

  const goPrev = () => setActive((prev) => (prev - 1 + slideCount) % slideCount);
  const goNext = () => setActive((prev) => (prev + 1) % slideCount);

  return (
    <div className="grid min-h-dvh-safe w-full bg-background lg:grid-cols-12">
      {/* Left Promotional Slides Panel */}
      <aside
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        aria-label="WatBot platform highlights"
        className="relative hidden flex-col justify-between overflow-hidden border-r border-emerald-500/15 bg-gradient-to-br from-[#030806] via-[#052419] to-[#003B29] p-10 text-white lg:col-span-6 lg:flex xl:col-span-7 xl:p-14"
      >
        {/* Subtle decorative emerald glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#00C875]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-[#39FF71]/10 blur-3xl"
        />

        {/* Top Header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center">
            <BrandLogo size="md" variant="full" />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#39FF71]/30 bg-[#00C875]/15 px-3 py-1 text-xs font-semibold text-[#6ee7b7]">
            <Sparkles className="size-3.5" aria-hidden="true" />
            {t("badge")}
          </span>
        </div>

        {/* Active Promotional Slide */}
        {currentSlide ? (
          <div className="relative z-10 my-auto py-8">
            <div
              key={active}
              className="max-w-xl animate-in fade-in slide-in-from-right-3 duration-500"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#6ee7b7]">
                <SlideIcon className="size-3.5" aria-hidden="true" />
                {currentSlide.eyebrow}
              </div>

              <h2 className="mt-5 text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
                {currentSlide.title}
              </h2>

              <p className="mt-4 text-base leading-relaxed text-emerald-100/80">
                {currentSlide.description}
              </p>

              {/* Elevated Product Preview Card */}
              <div className="mt-8 rounded-2xl border border-white/12 bg-[#04120c]/75 p-6 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-200/60">
                      {currentSlide.metricLabel}
                    </p>
                    <p className="mt-0.5 text-xl font-bold text-[#39FF71]">
                      {currentSlide.metricValue}
                    </p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00C875]/20 text-[#39FF71]">
                    <SlideIcon className="size-5" aria-hidden="true" />
                  </div>
                </div>

                <ul className="mt-4 grid gap-2.5 sm:grid-cols-3">
                  {currentSlide.previewItems.map((item) => (
                    <li
                      key={item}
                      className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-emerald-50"
                    >
                      <CheckCircle2
                        className="size-3.5 shrink-0 text-[#00C875]"
                        aria-hidden="true"
                      />
                      <span className="truncate">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Slide Controls */}
            <div className="mt-8 flex items-center justify-between gap-4">
              <div
                className="flex items-center gap-2"
                role="tablist"
                aria-label="Promotional slides"
              >
                {slides.map((s, idx) => {
                  const isActive = idx === active;
                  return (
                    <button
                      key={s.eyebrow}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Slide ${idx + 1}: ${s.eyebrow}`}
                      onClick={() => setActive(idx)}
                      className={cn(
                        "h-2 rounded-full transition-all",
                        isActive
                          ? "w-8 bg-[#39FF71]"
                          : "w-2 bg-white/25 hover:bg-white/50",
                      )}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label={t("prevSlide")}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-colors hover:bg-white/15"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label={t("nextSlide")}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition-colors hover:bg-white/15"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Footer Tagline */}
        <p className="relative z-10 text-xs font-medium text-emerald-100/60">
          {t("footerTag")}
        </p>
      </aside>

      {/* Right Authentication Card / Popup Panel */}
      <main className="relative flex flex-col justify-between bg-background px-4 py-6 sm:px-8 lg:col-span-6 lg:px-10 xl:col-span-5">
        {/* Top Utility Bar */}
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="lg:invisible">
            <BrandLogo size="sm" variant="full" />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <ModeToggle />
          </div>
        </div>

        {/* Mobile Compact Promo Banner */}
        {currentSlide ? (
          <div className="mx-auto mt-5 w-full max-w-md rounded-xl border border-primary/25 bg-gradient-to-r from-[#030806] to-[#003B29] px-4 py-3 text-white lg:hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6ee7b7]">
                  {t("badge")}
                </p>
                <p className="truncate text-sm font-semibold text-white">
                  {currentSlide.title}
                </p>
              </div>
              <SlideIcon
                className="size-5 shrink-0 text-[#39FF71]"
                aria-hidden="true"
              />
            </div>
          </div>
        ) : null}

        {/* Centered Auth Popup/Card */}
        <div className="mx-auto my-8 flex w-full max-w-md flex-1 flex-col items-center justify-center">
          {topSlot}
          <div className="w-full rounded-2xl shadow-xl shadow-black/5 dark:shadow-black/30">
            {children}
          </div>
          <BrandSupportFooter />
        </div>
      </main>
    </div>
  );
}
