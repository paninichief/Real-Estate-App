import type { ReactNode } from "react";

/**
 * The established DealFactor small-label pattern (rounded-full border pill),
 * reused verbatim from `manual-deal-results.tsx` / `property-facts-table.tsx`
 * conventions. Text-based — status is never conveyed by color alone, so this
 * remains legible without relying on the `tone` accent.
 */
export function StatusPill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warning" }) {
  const toneClasses =
    tone === "warning"
      ? "border-gold-500 text-gold-600 dark:text-gold-400"
      : "border-border-subtle text-ink-400";
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${toneClasses}`}>
      {children}
    </span>
  );
}
