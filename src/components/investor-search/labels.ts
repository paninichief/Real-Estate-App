import type { InvestorInputStatus } from "@/types/investment-profile";
import type { InvestorSearchSort, MatchScoreStatus } from "@/types/investor-search";
import type { OccupancyStatus, PropertyType } from "@/types/property";
import type { ScoreStatus } from "@/types/scoring";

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
