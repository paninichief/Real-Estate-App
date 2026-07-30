"use client";

import type { InvestorSearchViewMode } from "@/types/investor-search";

/**
 * Grid/list switcher only (Milestone 4 Part 2 Batch 2, section F). Map and
 * split modes are defined on `InvestorSearchViewMode` for a later batch but
 * are not offered here. Switching never reruns the search — it's pure
 * display state.
 */
export function ViewModeToggle({
  value,
  onChange,
}: {
  value: InvestorSearchViewMode;
  onChange: (mode: InvestorSearchViewMode) => void;
}) {
  return (
    <div role="group" aria-label="Result view" className="inline-flex rounded-md border border-border-subtle">
      <button
        type="button"
        aria-pressed={value === "grid"}
        onClick={() => onChange("grid")}
        className={`rounded-l-md px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-gold-500 ${
          value === "grid" ? "bg-navy-900 text-white dark:bg-gold-500 dark:text-navy-950" : "text-navy-900 hover:bg-surface-muted dark:text-white"
        }`}
      >
        Grid
      </button>
      <button
        type="button"
        aria-pressed={value === "list"}
        onClick={() => onChange("list")}
        className={`rounded-r-md border-l border-border-subtle px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-gold-500 ${
          value === "list" ? "bg-navy-900 text-white dark:bg-gold-500 dark:text-navy-950" : "text-navy-900 hover:bg-surface-muted dark:text-white"
        }`}
      >
        List
      </button>
    </div>
  );
}
