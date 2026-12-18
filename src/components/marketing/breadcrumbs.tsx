import Link from "next/link";
import { ChevronRight } from "lucide-react";

export interface MarketingBreadcrumbItem {
  label: string;
  href?: string;
}

export function MarketingBreadcrumbs({
  items,
}: {
  items: MarketingBreadcrumbItem[];
}) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
    >
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <span key={`${item.label}-${index}`} className="inline-flex items-center gap-1.5">
            {index > 0 ? (
              <ChevronRight className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
            ) : null}
            {item.href && !isLast ? (
              <Link
                href={item.href}
                className="inline-flex min-h-8 items-center rounded-sm px-1 font-medium hover:text-foreground"
              >
                {item.label}
              </Link>
            ) : (
              <span
                aria-current={isLast ? "page" : undefined}
                className="inline-flex min-h-8 items-center px-1 font-medium text-foreground"
              >
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
