"use client";

import { STRATEGY_DEFINITIONS } from "@/lib/investor-search/strategies";
import type { InvestorSearchStrategy } from "@/types/investor-search";

const STRATEGY_ORDER: InvestorSearchStrategy[] = [
  "section_8",
  "long_term_rental",
  "tenant_occupied",
  "multifamily",
  "fix_and_flip",
  "appreciation",
  "lower_risk",
  "beginner_friendly",
];

/**
 * The eight approved strategy quick-selects (Milestone 4 Part 2 Batch 2,
 * section C). Each button uses the existing `STRATEGY_DEFINITIONS` label —
 * selection logic itself lives entirely in the approved search engine
 * (`applyStrategy`); this component only tracks which one is selected.
 */
export function StrategyQuickSelects({
  selected,
  onSelect,
}: {
  selected: InvestorSearchStrategy | undefined;
  onSelect: (strategy: InvestorSearchStrategy | undefined) => void;
}) {
  return (
    <div role="group" aria-label="Investor strategies" className="flex flex-wrap items-center gap-2">
      {STRATEGY_ORDER.map((strategy) => {
        const isSelected = selected === strategy;
        return (
          <button
            key={strategy}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(isSelected ? undefined : strategy)}
            title={STRATEGY_DEFINITIONS[strategy].description}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-gold-500 ${
              isSelected
                ? "border-navy-900 bg-navy-900 text-white dark:border-gold-500 dark:bg-gold-500 dark:text-navy-950"
                : "border-border-subtle text-navy-900 hover:bg-surface-muted dark:text-white"
            }`}
          >
            {STRATEGY_DEFINITIONS[strategy].label}
          </button>
        );
      })}
      {selected && (
        <button
          type="button"
          onClick={() => onSelect(undefined)}
          className="text-sm font-medium text-ink-600 underline hover:text-navy-900 dark:text-ink-400 dark:hover:text-white"
        >
          Clear strategy
        </button>
      )}
    </div>
  );
}
