import type { NormalizedProperty, PropertyType } from "./property";
import type { PropertyInvestmentProfile } from "./investment-profile";
import type { ComparableSalesResult } from "./comparable-sale";
import type { PropertyScoreReport, ScoringCategory } from "./scoring";
import type { InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";

/**
 * Milestone 4 Part 2 Batch 1 — pure, deterministic Investor Search
 * foundation. These types describe the data the future Investor Search UI
 * will consume; no visual page is built against them yet
 * (IMPLEMENTATION_PLAN.md Milestone 4 Part 2).
 *
 * As with every other Milestone 4 type family, property facts
 * (`NormalizedProperty`) and investor-analysis assumptions
 * (`PropertyInvestmentProfile`) stay separate types — search criteria and
 * results reference both, but never merge rent/expenses/financing/scores
 * into `NormalizedProperty` itself.
 */

/** How results will eventually be displayed — defined now so the UI batch can rely on a stable contract, but no view is rendered in this batch. */
export type InvestorSearchViewMode = "grid" | "list" | "map" | "split";

/** WEBSITE_SPEC.md section 10.5's eight investor strategy quick-selections. */
export type InvestorSearchStrategy =
  | "section_8"
  | "long_term_rental"
  | "tenant_occupied"
  | "multifamily"
  | "fix_and_flip"
  | "appreciation"
  | "lower_risk"
  | "beginner_friendly";

/** WEBSITE_SPEC.md section 10.6 / 12.4's manual sort options, plus the default "best_match". */
export type InvestorSearchSort =
  | "best_match"
  | "monthly_cash_flow"
  | "cap_rate"
  | "cash_on_cash_return"
  | "risk"
  | "appreciation_potential"
  | "price"
  | "overall_score"
  | "days_on_market";

/** The occupancy filter a search can request — distinct from `OccupancyStatus` (the property-fact type), this is what the SEARCH is asking for. */
export type InvestorOccupancyFilter = "occupied" | "vacant";

/**
 * Whether one criterion could actually be evaluated for one result:
 * - "applied": evaluated successfully and used (to filter and/or rank).
 * - "unavailable_for_property": the criterion is a real, supported concept,
 *   but THIS property lacks the data needed to evaluate it (spec: "a
 *   property cannot satisfy a hard numerical filter when the required
 *   metric is unavailable" — such a property is excluded from that filter,
 *   not silently passed).
 * - "unsupported": Milestone 4 has no way to verify this criterion for ANY
 *   property (e.g. a numeric occupancy percentage, or real Section 8
 *   verification) — disclosed globally, not per-property.
 */
export type SearchCriterionStatus = "applied" | "unavailable_for_property" | "unsupported";

export interface CriterionEvaluation {
  /** Stable key naming the criterion, e.g. "maxPrice", "occupancy", "section8". */
  key: string;
  status: SearchCriterionStatus;
  /** Human-readable explanation, required whenever status isn't "applied". */
  detail?: string;
}

/**
 * Fully parsed + strategy-merged search criteria. Every field is optional —
 * absence means "not requested," never a fabricated default. `rawQuery` and
 * `unrecognizedTerms` exist so a future UI can honestly show the user what
 * was and wasn't understood.
 */
export interface InvestorSearchCriteria {
  rawQuery: string;
  strategy?: InvestorSearchStrategy;

  location?: { detroit?: boolean; city?: string; state?: string };
  minPrice?: number;
  maxPrice?: number;
  bedrooms?: number;
  bathrooms?: number;
  propertyType?: PropertyType;
  /** Explicit unit count 1–4, from direct wording ("four-unit") or unambiguous property-type mapping (duplex=2, triplex=3, fourplex=4). */
  unitCount?: number;
  /** True when the strategy/wording implies "2+ units" without a single exact count (e.g. the multifamily strategy). */
  multifamilyOnly?: boolean;
  occupancy?: InvestorOccupancyFilter;

  /** Vague "positive cash flow" wording — a ranking preference, never a numeric filter. */
  positiveCashFlow?: boolean;
  /** Only set when the query stated an exact dollar amount. */
  minMonthlyCashFlow?: number;
  /** Only set when the query stated an exact percentage. */
  minCapRatePercent?: number;
  /** Only set when the query stated an exact percentage. */
  minCashOnCashReturnPercent?: number;

  lowerRisk?: boolean;
  appreciationFocus?: boolean;
  fixAndFlipFocus?: boolean;
  beginnerFriendly?: boolean;
  multifamily?: boolean;
  longTermRental?: boolean;
  section8?: boolean;

  /**
   * A stated occupancy PERCENTAGE (e.g. "at least 50% occupancy"). Always
   * globally unsupported in Milestone 4 — `NormalizedProperty` has no
   * numeric occupancy-rate fact, only the optional occupied/vacant/
   * partially_occupied status — so this is preserved for disclosure only
   * and never used to filter or fabricate a match.
   */
  minOccupancyPercent?: number;

  /** Minimum overall investor score (0–100), when explicitly requested. */
  minInvestorScore?: number;

  /** Free-text fragments the parser recognized as present but could not map to any supported criterion — preserved verbatim for UI disclosure, never silently dropped. */
  unrecognizedTerms: string[];
}

export interface SearchMatchReason {
  text: string;
}

/**
 * Milestone 4 Part 2 Batch 1A (section D): honesty vocabulary for
 * `matchScore` itself, mirroring `ScoreStatus`'s spirit without reusing it
 * verbatim — a match score is never "not_applicable," only ever absent
 * (`insufficient_data`), thin (`low_confidence`), or fully formed (`scored`).
 */
export type MatchScoreStatus = "scored" | "low_confidence" | "insufficient_data";

export interface SearchNotice {
  /** Stable machine-readable code, e.g. "section8_verification_deferred". */
  code: string;
  message: string;
  severity: "info" | "warning";
}

export interface SearchFollowUp {
  id: string;
  question: string;
  topic: "price" | "location" | "goal";
}

/** One property's fully assembled search result — everything the future UI needs, honestly labeled. */
export interface InvestorSearchResult {
  property: NormalizedProperty;
  profile: PropertyInvestmentProfile;
  financials: InvestorFinancialCalculationResults;
  comps: ComparableSalesResult;
  scoreReport: PropertyScoreReport;
  /** 0–100 deterministic ranking figure — see match-score.ts. Null when no ranking signal could be evaluated at all (matchScoreStatus "insufficient_data"). */
  matchScore: number | null;
  /** Honesty status for `matchScore` — see match-score.ts's documented formula and thresholds. */
  matchScoreStatus: MatchScoreStatus;
  /** 0–1. `evidenceCoverage × averageSignalConfidence` — see match-score.ts. Null only when matchScoreStatus is "insufficient_data". */
  matchScoreConfidence: number | null;
  /** 0–1 fraction of the total INTENDED signal weight (overall 0.4 + emphasized categories 0.6) that actually had a usable score — never renormalized, unlike matchScore's own weighted average. */
  matchScoreEvidenceCoverage: number;
  /** 2–3 deterministic reasons when the data supports them — never fabricated up to a fixed count. */
  matchReasons: SearchMatchReason[];
  appliedCriteria: CriterionEvaluation[];
  unavailableCriteria: CriterionEvaluation[];
  unsupportedCriteria: CriterionEvaluation[];
  notices: SearchNotice[];
  rubricVersion: string;
}

/**
 * Batch 5A-2 (Finding 2: written-query ranking priority). Which tier
 * supplied one emphasized category's ranking weight — `"overall"` is the
 * fixed Part 1 Overall Investor Score signal (never tied to a specific
 * `ScoringCategory`, hence `category: null` on that one entry); every other
 * entry names the exact category it emphasizes.
 */
export type EmphasisSource = "written_or_filter" | "strategy" | "overall";

export interface EmphasisSignal {
  category: ScoringCategory | null;
  source: EmphasisSource;
  weight: number;
}

export interface InvestorSearchResponse {
  criteria: InvestorSearchCriteria;
  sort: InvestorSearchSort;
  results: InvestorSearchResult[];
  /** Deterministic optional follow-ups for a very broad search — at most 2, per WEBSITE_SPEC.md section 10.4. */
  followUps: SearchFollowUp[];
  /** Search-wide notices (e.g. Section 8 verification deferred, sort has no supporting data) — distinct from any one result's own notices. */
  notices: SearchNotice[];
  /** Emphasized category dimensions derived from the criteria (vague wording + strategy), used to compute matchReasons and (pre-Batch-5A-2) matchScore — exposed for transparency/testability. Unchanged in shape: still the flat union of every emphasized category, regardless of source. */
  emphasizedCategories: ScoringCategory[];
  /** Batch 5A-2: the detailed, per-source weighted breakdown actually used to compute each result's matchScore — written-query/explicit-filter preferences (0.45) outweigh a selected strategy (0.15) when both are present; a single source keeps the full legacy pool. See match-score.ts's own doc comment for the exact formula. */
  emphasisSignals: EmphasisSignal[];
}
