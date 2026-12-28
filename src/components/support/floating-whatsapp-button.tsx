"use client";

import { usePathname } from "next/navigation";
import { BRAND, getWhatsAppSupportUrl } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * Global floating WhatsApp customer-support button.
 *
 * Mounted in the root layout so it appears across both the public website
 * and the authenticated CRM dashboard. Shifts slightly upward on `/inbox`
 * mobile/tablet views so it never overlaps the message composer's Send button.
 */
export function FloatingWhatsAppButton() {
  const pathname = usePathname() ?? "/";
  const isInbox = pathname.startsWith("/inbox");
  const href = getWhatsAppSupportUrl(BRAND.whatsappDefaultMessage);

  return (
    <div
      className={cn(
        "fixed z-50 flex items-center gap-2.5",
        isInbox
          ? "bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] right-[calc(1rem+env(safe-area-inset-right,0px))] lg:bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] lg:right-[calc(1.5rem+env(safe-area-inset-right,0px))]"
          : "bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] right-[calc(1.25rem+env(safe-area-inset-right,0px))]",
      )}
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title="Chat with WatBot Support"
        aria-label="Chat with WatBot Support"
        className="group relative flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-full bg-[#25D366] p-3 text-[#052e16] shadow-lg ring-1 ring-black/10 transition-all duration-200 [@media(hover:hover)]:hover:-translate-y-0.5 hover:bg-[#22C35E] hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366] focus-visible:ring-offset-2 focus-visible:ring-offset-background md:px-4 md:py-2.5"
      >
        {/* Hover tooltip on desktop/keyboard focus */}
        <span
          role="tooltip"
          className="pointer-events-none absolute right-0 bottom-full mb-2 hidden whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1 text-xs font-medium text-popover-foreground opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 md:block"
        >
          Chat with WatBot Support
        </span>

        {/* Official WhatsApp glyph */}
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-6 w-6 shrink-0"
          aria-hidden="true"
        >
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.77 14.01c-.24.68-1.42 1.3-1.97 1.38-.5.07-1.14.1-1.84-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.9-4.27-5.05-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.59.83 2.04.9 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.3.76 1.26 1.63 2.04 1.12 1 2.06 1.31 2.36 1.46.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.96.3.15.5.22.57.34.07.13.07.72-.17 1.4Z" />
        </svg>

        <span className="hidden text-xs font-semibold tracking-tight md:inline">
          WatBot Support
        </span>
      </a>
    </div>
  );
}
