import type { ScoringCategory } from "@/types/scoring";
import type { InvestorFinancialInputSourceStatus } from "@/lib/investor-analysis/to-financial-engine-inputs";
import type { InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";
import { FACT_STATUS_LABELS } from "@/lib/property-data/labels";
import { INVESTOR_INPUT_STATUS_LABELS } from "@/components/investor-search/labels";

/**
 * UI-only display labels for the Full Investor Analysis page (Milestone 4
 * Part 3). Deliberately kept out of `src/lib/` — presentation only, never
 * affects scoring, financial calculation, or comparable-sales logic.
 */

/**
 * Unlike `investor-search/labels.ts`'s `SCORING_CATEGORY_LABELS` (Quick
 * View-specific, deliberately excludes `section_8_suitability` so Quick View
 * never renders anything that could look like a Section 8 verification
 * claim), the Full Investor Analysis page must render every category,
 * including Section 8 suitability — always "not applicable" in Milestone 4,
 * shown honestly as such (WEBSITE_SPEC.md section 8.6).
 */
export const FULL_SCORING_CATEGORY_LABELS: Record<ScoringCategory, string> = {
  cash_flow: "Cash flow",
  risk: "Risk",
  appreciation: "Appreciation",
  flip_potential: "Flip potential",
  beginner_suitability: "Beginner suitability",
  balanced_deal_quality: "Balanced deal quality",
  section_8_suitability: "Section 8 suitability",
};

/** Fixed order for rendering all 7 categories (category-score-grid.tsx, CP4). */
export const FULL_SCORING_CATEGORIES: ScoringCategory[] = [
  "cash_flow",
  "risk",
  "appreciation",
  "flip_potential",
  "beginner_suitability",
  "balanced_deal_quality",
  "section_8_suitability",
];

/**
 * `toFinancialEngineInputs`'s provenance fields are typed as
 * `InvestorFinancialInputSourceStatus = FactStatus | InvestorInputStatus` —
 * either a raw property fact's status or an investor-analysis assumption's
 * status, whichever kind of source produced that mapped input. This merges
 * the two ALREADY EXISTING label maps (never reconstructing either
 * vocabulary) so any value of the combined type resolves to its established
 * display label. In practice `financialInputs.provenance.downPayment` (the
 * only field this page reads from this map) is always an
 * `InvestorInputStatus`, since down payment is profile-sourced, not a
 * `PropertyFact` — but the type is the full union, so both source maps are
 * covered. The three values shared by both vocabularies (`estimated`,
 * `not_available`, `insufficient_data`) already carry the identical label in
 * both source maps, so there is no discrepancy to resolve either way.
 */
const FINANCIAL_INPUT_SOURCE_STATUS_LABELS: Record<InvestorFinancialInputSourceStatus, string> = {
  ...FACT_STATUS_LABELS,
  ...INVESTOR_INPUT_STATUS_LABELS,
};

export function financialInputSourceStatusLabel(status: InvestorFinancialInputSourceStatus): string {
  return FINANCIAL_INPUT_SOURCE_STATUS_LABELS[status];
}

/** Human labels for each `InvestorFinancialCalculationResults` metric, used by `deriveMissingOrLowConfidenceNotes` (`top-summary-highlights.ts`) to name an unavailable metric. */
export const FINANCIAL_METRIC_LABELS: Record<keyof InvestorFinancialCalculationResults, string> = {
  pricePerSquareFoot: "Price per square foot",
  annualRentalIncome: "Annual rental income",
  loanAmount: "Loan amount",
  monthlyMortgagePayment: "Monthly mortgage payment",
  totalMonthlyOperatingExpenses: "Total monthly operating expenses",
  totalAnnualOperatingExpenses: "Total annual operating expenses",
  monthlyNOI: "Monthly NOI",
  annualNOI: "Annual NOI",
  monthlyCashFlow: "Monthly cash flow",
  annualCashFlow: "Annual cash flow",
  capRate: "Cap rate",
  cashOnCashReturn: "Cash-on-cash return",
};

/** Fixed, explicit key order — deliberately not `Object.keys(financials)`, so `deriveMissingOrLowConfidenceNotes`'s output order never depends on object key enumeration. */
export const FINANCIAL_METRIC_KEYS: (keyof InvestorFinancialCalculationResults)[] = [
  "pricePerSquareFoot",
  "annualRentalIncome",
  "loanAmount",
  "monthlyMortgagePayment",
  "totalMonthlyOperatingExpenses",
  "totalAnnualOperatingExpenses",
  "monthlyNOI",
  "annualNOI",
  "monthlyCashFlow",
  "annualCashFlow",
  "capRate",
  "cashOnCashReturn",
];
