import type { InvestorInputStatus } from "@/types/investment-profile";
import type { InvestorSearchSort, MatchScoreStatus } from "@/types/investor-search";
import type { OccupancyStatus, PropertyType } from "@/types/property";
import type { ComparableSalesConfidenceStatus } from "@/types/comparable-sale";
import type { ScoreStatus, ScoringCategory } from "@/types/scoring";
import type { FinancialMetricProvenance } from "@/lib/investor-analysis/calculate-investor-financials";

/**
 * UI-only display labels for the investor-search page (Milestone 4 Part 2
 * Batch 2). Deliberately kept out of `src/lib/investor-search/` — that
 * directory is the approved, tested search engine; this file is presentation
 * only and never affects filtering, scoring, sorting, or parsing.
 */

/** Mirrors the honesty intent documented on `InvestorInputStatus` itself — "mock_estimate" must always read as explicitly synthetic, never as a real market figure. */
export const INVESTOR_INPUT_STATUS_LABELS: Record<InvestorInputStatus, string> = {
  estimated: "Estimated",
  mock_estimate: "Mock estimate",
  default_assumption: "Default assumption",
  user_input: "User input",
  not_available: "Not available",
  insufficient_data: "Insufficient data",
};

export const SCORE_STATUS_LABELS: Record<ScoreStatus, string> = {
  scored: "Scored",
  not_applicable: "Not applicable",
  insufficient_data: "Insufficient data",
  low_confidence: "Low confidence",
};

export const MATCH_SCORE_STATUS_LABELS: Record<MatchScoreStatus, string> = {
  scored: "Scored",
  low_confidence: "Low confidence",
  insufficient_data: "Insufficient data",
};

export const OCCUPANCY_STATUS_LABELS: Record<OccupancyStatus, string> = {
  occupied: "Tenant-occupied",
  vacant: "Vacant",
  partially_occupied: "Partially occupied",
};

export const PROPERTY_TYPE_FILTER_LABELS: Record<Exclude<PropertyType, "unknown">, string> = {
  single_family: "Single-family",
  condo: "Condominium",
  townhouse: "Townhouse",
  duplex: "Duplex",
  triplex: "Triplex",
  fourplex: "Fourplex",
};

export const SORT_LABELS: Record<InvestorSearchSort, string> = {
  best_match: "Best match",
  monthly_cash_flow: "Monthly cash flow",
  cap_rate: "Cap rate",
  cash_on_cash_return: "Cash-on-cash return",
  risk: "Lower risk",
  appreciation_potential: "Appreciation potential",
  price: "Price",
  overall_score: "Overall investor score",
  days_on_market: "Days on market",
};

/**
 * Batch 3 (Quick View, section A "key category scores"). `section_8_suitability`
 * is deliberately excluded from this map — it always resolves to
 * "not_applicable" in Milestone 4 (see scoring/engine.ts), and Quick View
 * must never display anything that could look like a Section 8
 * verification claim, so that category is never rendered at all rather than
 * shown as a labeled "not applicable" score.
 */
export const SCORING_CATEGORY_LABELS: Partial<Record<ScoringCategory, string>> = {
  cash_flow: "Cash flow",
  risk: "Risk",
  appreciation: "Appreciation",
  flip_potential: "Flip potential",
  beginner_suitability: "Beginner suitability",
  balanced_deal_quality: "Balanced deal quality",
};

/** The 6 categories Quick View renders, in a fixed, documented order — never includes `section_8_suitability`. */
export const QUICK_VIEW_SCORING_CATEGORIES: ScoringCategory[] = [
  "cash_flow",
  "risk",
  "appreciation",
  "flip_potential",
  "beginner_suitability",
  "balanced_deal_quality",
];

export const COMPS_STATUS_LABELS: Record<ComparableSalesConfidenceStatus, string> = {
  confident: "Confident",
  low_confidence: "Low confidence",
  insufficient_data: "Insufficient data",
};

/**
 * Batch 5A-1b (Finding 5: estimate-based financial disclosures). The five
 * compact display categories for a calculated financial metric's rolled-up
 * provenance — "Not available" isn't a `FinancialMetricProvenance` value
 * (a metric that's missing a required input is already `"unavailable"`
 * before it ever reaches this label map); it's listed here only so this map
 * stays visually adjacent to, and easy to cross-check against, the other
 * four.
 */
export const FINANCIAL_METRIC_PROVENANCE_LABELS: Record<FinancialMetricProvenance, string> = {
  source_supported: "Source-supported",
  user_input: "User inputs",
  estimated: "Estimated",
  estimate_based: "Estimate-based",
};
export const FINANCIAL_METRIC_NOT_AVAILABLE_LABEL = "Not available";
