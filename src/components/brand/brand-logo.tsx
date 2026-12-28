import Image from "next/image";
import { cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  variant?: "compact" | "full";
  showSubtitle?: boolean;
  priority?: boolean;
  className?: string;
  textClassName?: string;
}

const COMPACT_SIZE = {
  sm: {
    iconPx: 32,
    iconClass: "h-8 w-8",
    title: "text-sm font-bold tracking-tight",
    subtitle: "text-[10px]",
  },
  md: {
    iconPx: 36,
    iconClass: "h-9 w-9",
    title: "text-base font-bold tracking-tight",
    subtitle: "text-[11px]",
  },
  lg: {
    iconPx: 44,
    iconClass: "h-11 w-11",
    title: "text-xl font-bold tracking-tight",
    subtitle: "text-xs",
  },
} as const;

const FULL_SIZE = {
  sm: { width: 124, height: 44, sizes: "124px", className: "h-10 w-auto" },
  md: { width: 169, height: 60, sizes: "169px", className: "h-14 w-auto" },
  lg: {
    width: 225,
    height: 80,
    sizes: "(max-width: 640px) 180px, 225px",
    className: "h-18 w-auto",
  },
} as const;

/**
 * Official WatBot brand mark and lockup.
 *
 * - `compact`: Uses the extracted WatBot emblem icon + sharp two-tone wordmark,
 *   ideal for navigation bars and compact sidebars in light and dark mode.
 * - `full`: Uses the full official WatBot lockup PNG ("WatBot – By Sell Tech
 *   IND. Productions • Chat • Automate • Grow") on a crisp surface-safe badge.
 */
export function BrandLogo({
  size = "md",
  variant = "compact",
  showSubtitle = false,
  priority = false,
  className,
  textClassName,
}: BrandLogoProps) {
  if (variant === "full") {
    const f = FULL_SIZE[size];
    return (
      <div
        className={cn(
          "inline-flex items-center justify-center rounded-xl transition-colors dark:bg-white dark:px-3.5 dark:py-2 dark:shadow-xs",
          className,
        )}
      >
        <Image
          src={BRAND.logoPath}
          alt={`${BRAND.fullName} — ${BRAND.tagline}`}
          width={f.width}
          height={f.height}
          sizes={f.sizes}
          quality={75}
          priority={priority}
          className={cn("object-contain", f.className)}
        />
      </div>
    );
  }

  const s = COMPACT_SIZE[size];

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <Image
        src={BRAND.iconPath}
        alt={BRAND.name}
        width={s.iconPx}
        height={s.iconPx}
        className={cn("shrink-0 object-contain drop-shadow-xs", s.iconClass)}
      />
      <div className="flex min-w-0 flex-col leading-none">
        <span className={cn("tracking-tight", s.title, textClassName)}>
          <span className="text-foreground">Wat</span>
          <span className="text-emerald-600 dark:text-emerald-400">Bot</span>
        </span>
        {showSubtitle ? (
          <span
            className={cn(
              "mt-0.5 truncate font-medium text-muted-foreground",
              s.subtitle,
            )}
          >
            {BRAND.subtitle}
          </span>
        ) : null}
      </div>
    </div>
  );
}
