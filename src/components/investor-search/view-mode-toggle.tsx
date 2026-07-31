"use client";

import type { InvestorSearchViewMode } from "@/types/investor-search";

const VIEW_MODES: { mode: InvestorSearchViewMode; label: string }[] = [
  { mode: "grid", label: "Grid" },
  { mode: "list", label: "List" },
  { mode: "map", label: "Map" },
  { mode: "split", label: "Split" },
];

/**
 * Grid/List/Map/Split switcher (Milestone 4 Part 2 Batch 4B — Map and Split
 * added). Switching never reruns the search — it's pure display state.
 */
export function ViewModeToggle({
  value,
  onChange,
}: {
  value: InvestorSearchViewMode;
  onChange: (mode: InvestorSearchViewMode) => void;
}) {
  return (
    <div
      // Batch 5A-1a: stable lookup target for InvestorSearchClient's
      // Quick View focus-restoration fallback (unconditionally rendered in
      // every view mode, unlike a card/marker trigger which can disappear).
      id="investor-search-view-mode-toggle"
      role="group"
      aria-label="Result view"
      className="inline-flex rounded-md border border-border-subtle"
    >
      {VIEW_MODES.map(({ mode, label }, index) => (
        <button
          key={mode}
          type="button"
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
          className={`px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-gold-500 ${
            index === 0 ? "rounded-l-md" : "border-l border-border-subtle"
          } ${index === VIEW_MODES.length - 1 ? "rounded-r-md" : ""} ${
            value === mode ? "bg-navy-900 text-white dark:bg-gold-500 dark:text-navy-950" : "text-navy-900 hover:bg-surface-muted dark:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
