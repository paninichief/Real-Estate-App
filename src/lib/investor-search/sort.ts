import type { InvestorSearchResult, InvestorSearchSort, SearchNotice } from "@/types/investor-search";

/**
 * Deterministic manual sorting (WEBSITE_SPEC.md sections 10.6 / 12.4).
 * Every sort: missing values always sort AFTER available ones regardless of
 * direction, and ties (including two missing values) break on `property.id`
 * ascending — stable and repeatable for the exact same input every time.
 *
 * Direction choices are documented per field: financial/score metrics sort
 * descending (best first — highest cash flow, highest cap rate, etc.);
 * `risk` sorts descending too, consistent with Part 1's own convention that
 * a HIGHER risk-category score means LOWER actual risk (safest first);
 * `price` sorts ascending (cheapest first, the common real-estate default).
 */

type SortValueExtractor = (result: InvestorSearchResult) => number | null;
type SortDirection = "asc" | "desc";

interface SortDefinition {
  extractor: SortValueExtractor;
  direction: SortDirection;
  /** True when Milestone 4's data model has no way to ever supply this value for any result. */
  neverAvailable?: boolean;
}

const SORT_DEFINITIONS: Record<InvestorSearchSort, SortDefinition> = {
  best_match: { extractor: (r) => r.matchScore, direction: "desc" },
  monthly_cash_flow: {
    extractor: (r) => (r.financials.monthlyCashFlow.status === "calculated" ? r.financials.monthlyCashFlow.value : null),
    direction: "desc",
  },
  cap_rate: {
    extractor: (r) => (r.financials.capRate.status === "calculated" ? r.financials.capRate.value : null),
    direction: "desc",
  },
  cash_on_cash_return: {
    extractor: (r) => (r.financials.cashOnCashReturn.status === "calculated" ? r.financials.cashOnCashReturn.value : null),
    direction: "desc",
  },
  risk: {
    extractor: (r) => r.scoreReport.categories.find((c) => c.category === "risk")?.score ?? null,
    direction: "desc",
  },
  appreciation_potential: {
    extractor: (r) => r.scoreReport.categories.find((c) => c.category === "appreciation")?.score ?? null,
    direction: "desc",
  },
  price: { extractor: (r) => r.property.price.value, direction: "asc" },
  overall_score: { extractor: (r) => r.scoreReport.overall.score, direction: "desc" },
  // The current data model has no days-on-market fact anywhere — never fabricated.
  days_on_market: { extractor: () => null, direction: "asc", neverAvailable: true },
};

export interface SortOutcome {
  sorted: InvestorSearchResult[];
  /** Present whenever the chosen sort has no supporting data across every result (always true for days_on_market). */
  notice: SearchNotice | null;
}

export function sortResults(results: InvestorSearchResult[], sort: InvestorSearchSort): SortOutcome {
  const definition = SORT_DEFINITIONS[sort];
  const withValues = results.map((result) => ({ result, value: definition.extractor(result) }));

  withValues.sort((a, b) => {
    if (a.value === null && b.value === null) return a.result.property.id.localeCompare(b.result.property.id);
    if (a.value === null) return 1;
    if (b.value === null) return -1;
    if (a.value === b.value) return a.result.property.id.localeCompare(b.result.property.id);
    return definition.direction === "desc" ? b.value - a.value : a.value - b.value;
  });

  const hasNoData = withValues.length > 0 && withValues.every((w) => w.value === null);
  const notice: SearchNotice | null =
    definition.neverAvailable || hasNoData
      ? {
          code: "sort_data_unavailable",
          message: `The "${sort}" sort has no supporting data for these results in Milestone 4 — showing a stable fallback order instead.`,
          severity: "info",
        }
      : null;

  return { sorted: withValues.map((w) => w.result), notice };
}
