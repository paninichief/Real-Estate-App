"use client";

import type { InvestorSearchSort } from "@/types/investor-search";
import { SORT_LABELS } from "./labels";

const SORT_ORDER: InvestorSearchSort[] = [
  "best_match",
  "monthly_cash_flow",
  "cap_rate",
  "cash_on_cash_return",
  "risk",
  "appreciation_potential",
  "price",
  "overall_score",
  "days_on_market",
];

/** Uses the existing approved sorting engine only — this control just selects which sort key to request (Milestone 4 Part 2 Batch 2, section E). */
export function SortControl({ value, onChange }: { value: InvestorSearchSort; onChange: (sort: InvestorSearchSort) => void }) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="investor-search-sort" className="text-sm font-medium text-navy-900 dark:text-white">
        Sort by
      </label>
      <select
        id="investor-search-sort"
        value={value}
        onChange={(event) => onChange(event.target.value as InvestorSearchSort)}
        className="rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500 dark:text-white"
      >
        {SORT_ORDER.map((sort) => (
          <option key={sort} value={sort}>
            {SORT_LABELS[sort]}
          </option>
        ))}
      </select>
    </div>
  );
}
