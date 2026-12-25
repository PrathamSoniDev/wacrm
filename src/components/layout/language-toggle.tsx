"use client";

import { Check, Globe } from "lucide-react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LOCALE_COOKIE_NAME,
  LOCALE_META,
  isSupportedLocale,
  type AppLocale,
} from "@/i18n/locales";
import { cn } from "@/lib/utils";

export function LanguageToggle({ className }: { className?: string }) {
  const activeLocale = useLocale();
  const router = useRouter();
  const current =
    LOCALE_META.find((l) => l.code === activeLocale) ?? LOCALE_META[0];

  const handleSelect = (code: AppLocale) => {
    if (code === activeLocale || !isSupportedLocale(code)) return;
    document.cookie = `${LOCALE_COOKIE_NAME}=${code}; path=/; max-age=31536000; SameSite=Lax`;
    document.documentElement.lang = code;
    router.refresh();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Change language"
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-md border border-border/80 bg-background/60 px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          className,
        )}
      >
        <Globe className="size-3.5 text-primary" aria-hidden="true" />
        <span>{current.short}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="min-w-44 bg-popover text-popover-foreground ring-border"
      >
        {LOCALE_META.map((item) => {
          const isSelected = item.code === activeLocale;
          return (
            <DropdownMenuItem
              key={item.code}
              onClick={() => handleSelect(item.code)}
              className="flex cursor-pointer items-center justify-between gap-3 text-popover-foreground focus:bg-accent focus:text-accent-foreground"
            >
              <span className="flex items-center gap-2">
                <span className="w-6 font-mono text-[11px] font-semibold text-muted-foreground">
                  {item.short}
                </span>
                <span className="text-sm font-medium">{item.nativeLabel}</span>
              </span>
              {isSelected ? (
                <Check className="size-4 text-primary" aria-hidden="true" />
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
