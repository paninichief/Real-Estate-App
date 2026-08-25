import type { NormalizedProperty } from "@/types/property";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import type { FinancialEngineInputMapping } from "@/lib/investor-analysis/to-financial-engine-inputs";
import type { InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";
import type { ComparableSalesResult } from "@/types/comparable-sale";
import type { PropertyScoreReport } from "@/types/scoring";

/**
 * Milestone 4 Part 3, CP1. Everything the Full Investor Analysis page
 * (`/property/[propertyId]/investor`) needs for one property, assembled once
 * — mirrors the same five core objects `searchInvestorProperties()` produces
 * per result (`src/lib/investor-search/assemble.ts`), plus `financialInputs`
 * (needed for the page's "Down payment" line and its real provenance; the
 * search assembly never surfaces this). Deliberately NOT a reuse of
 * `InvestorSearchResult` — that type carries search-only fields
 * (`matchScore`, `matchReasons`, `appliedCriteria`, `notices`, etc.) that
 * have no meaning on a single-property detail page.
 */
export interface InvestorAnalysisAssembly {
  property: NormalizedProperty;
  profile: PropertyInvestmentProfile;
  /** Both `.inputs` and `.provenance`, exactly as returned by `toFinancialEngineInputs` — never reconstructed or inferred downstream. */
  financialInputs: FinancialEngineInputMapping;
  financials: InvestorFinancialCalculationResults;
  comps: ComparableSalesResult;
  scoreReport: PropertyScoreReport;
}

/**
 * A discriminated result, not a plain nullable return — "the property
 * doesn't exist" and "the property exists but has no investment profile" are
 * genuinely different situations requiring different route behavior (a 404
 * versus an honest "analysis not available" page showing the real property),
 * and must never be collapsed into one.
 */
export type InvestorAnalysisAssemblyResult =
  | { status: "property_not_found" }
  | { status: "analysis_unavailable"; property: NormalizedProperty }
  | { status: "ready"; assembly: InvestorAnalysisAssembly };
