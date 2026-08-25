import type { InvestorSearchCriteria, InvestorSearchStrategy } from "@/types/investor-search";
import type { ScoringCategory } from "@/types/scoring";

/**
 * The eight investor strategy quick-selections (WEBSITE_SPEC.md section
 * 10.5). Each strategy maps to explicit, documented search criteria and a
 * ranking preference (`emphasizedCategory`) — never an opaque black box.
 *
 * SECTION 8 RESTRICTION: the `section_8` strategy only sets
 * `criteria.section8 = true` — it intentionally has NO `emphasizedCategory`
 * (real Section 8 verification/suitability isn't built until Milestone 8;
 * Part 1's scoring engine always returns "not_applicable" for
 * `section_8_suitability`, and that must never be treated as evidence of
 * suitability, per IMPLEMENTATION_PLAN.md). The search assembly layer
 * (assemble.ts) is responsible for attaching the deferred-verification
 * notice whenever `criteria.section8` is set.
 */
export interface StrategyDefinition {
  strategy: InvestorSearchStrategy;
  label: string;
  description: string;
  /** Criteria this strategy sets when selected. Merged UNDER the written search's own parsed criteria — see `applyStrategy`. */
  criteria: Partial<InvestorSearchCriteria>;
  /** Category emphasized for ranking, or `null` when the strategy has no scoring-category equivalent (Section 8 only). */
  emphasizedCategory: ScoringCategory | null;
}

export const STRATEGY_DEFINITIONS: Record<InvestorSearchStrategy, StrategyDefinition> = {
  section_8: {
    strategy: "section_8",
    label: "Section 8",
    description:
      "Section 8 properties. Milestone 4 has no real Section 8 verification or suitability scoring — see the deferred notice attached to every Section 8 search.",
    criteria: { section8: true },
    emphasizedCategory: null,
  },
  long_term_rental: {
    strategy: "long_term_rental",
    label: "Long-term rental",
    description: "Buy-and-hold rental properties — emphasizes steady cash flow.",
    criteria: { longTermRental: true },
    emphasizedCategory: "cash_flow",
  },
  tenant_occupied: {
    strategy: "tenant_occupied",
    label: "Tenant-occupied",
    description: "Properties reported as already tenant-occupied.",
    criteria: { occupancy: "occupied" },
    emphasizedCategory: "cash_flow",
  },
  multifamily: {
    strategy: "multifamily",
    label: "Multifamily",
    description: "2–4 unit properties (duplex through fourplex).",
    criteria: { multifamily: true, multifamilyOnly: true },
    emphasizedCategory: "cash_flow",
  },
  fix_and_flip: {
    strategy: "fix_and_flip",
    label: "Fix-and-flip",
    description: "Value-add / flip candidates — emphasizes flip potential.",
    criteria: { fixAndFlipFocus: true },
    emphasizedCategory: "flip_potential",
  },
  appreciation: {
    strategy: "appreciation",
    label: "Appreciation",
    description: "Properties with appreciation upside.",
    criteria: { appreciationFocus: true },
    emphasizedCategory: "appreciation",
  },
  lower_risk: {
    strategy: "lower_risk",
    label: "Lower risk",
    description: "Lower-risk properties.",
    criteria: { lowerRisk: true },
    emphasizedCategory: "risk",
  },
  beginner_friendly: {
    strategy: "beginner_friendly",
    label: "Beginner-friendly",
    description: "Simple, lower-complexity properties for first-time investors.",
    criteria: { beginnerFriendly: true },
    emphasizedCategory: "beginner_suitability",
  },
};

/**
 * Merges a strategy's own criteria UNDER the already-parsed written-search
 * criteria. The written search's own fields always win — per
 * WEBSITE_SPEC.md section 10.7's ranking priority (current written search,
 * then selected goal/strategy, then saved profile preferences) — a strategy
 * only fills in fields the written search left unset. Returns the original
 * criteria unchanged (a new object, still no mutation) when no strategy is selected.
 */
export function applyStrategy(
  parsed: InvestorSearchCriteria,
  strategy: InvestorSearchStrategy | undefined,
): InvestorSearchCriteria {
  if (!strategy) return { ...parsed };

  const definition = STRATEGY_DEFINITIONS[strategy];
  const merged: InvestorSearchCriteria = { ...parsed, strategy };

  for (const [key, value] of Object.entries(definition.criteria) as Array<
    [keyof InvestorSearchCriteria, InvestorSearchCriteria[keyof InvestorSearchCriteria]]
  >) {
    if (merged[key] === undefined) {
      (merged as unknown as Record<string, unknown>)[key] = value;
    }
  }

  return merged;
}

/** Fields `applyCriteriaOverrides` never touches, even if present in the caller's object — both are always derived from/preserve the written query, never a filter-control concern. */
const NON_OVERRIDABLE_KEYS = new Set<keyof InvestorSearchCriteria>(["rawQuery", "unrecognizedTerms"]);

/**
 * Overlays explicit filter-control values (Milestone 4 Part 2 Batch 2's
 * filter panel) on top of already-parsed-and-strategy-filled criteria.
 * Unlike `applyStrategy` (which only fills gaps left unset), an override
 * REPLACES whatever value was already there — for a key actually present in
 * `overrides` with a defined value, explicit filter-panel input is the most
 * deliberate, most recent user action, so it wins over both the written
 * query and the selected strategy for that one field. A key absent from
 * `overrides`, or present but `undefined`, is left completely untouched —
 * this is what keeps an empty/cleared filter control from erasing anything
 * the written query or strategy already established for a DIFFERENT field.
 * `rawQuery`/`unrecognizedTerms` can never be overridden, so the original
 * written query is always preserved for display. Never mutates its input.
 */
export function applyCriteriaOverrides(
  criteria: InvestorSearchCriteria,
  overrides: Partial<InvestorSearchCriteria> | undefined,
): InvestorSearchCriteria {
  if (!overrides) return { ...criteria };

  const merged: InvestorSearchCriteria = { ...criteria };

  for (const [key, value] of Object.entries(overrides) as Array<
    [keyof InvestorSearchCriteria, InvestorSearchCriteria[keyof InvestorSearchCriteria]]
  >) {
    if (value === undefined || NON_OVERRIDABLE_KEYS.has(key)) continue;
    (merged as unknown as Record<string, unknown>)[key] = value;
  }

  return merged;
}
