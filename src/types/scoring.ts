/**
 * The seven investor category scores required by WEBSITE_SPEC.md section 13
 * (cash flow, risk, appreciation, flip potential, beginner suitability,
 * balanced deal quality, Section 8 suitability) plus the overall score.
 * Section 8 suitability always resolves to "not_applicable" in Milestone 4 —
 * the real module doesn't exist until Milestone 8 (IMPLEMENTATION_PLAN.md).
 */
export type ScoringCategory =
  | "cash_flow"
  | "risk"
  | "appreciation"
  | "flip_potential"
  | "beginner_suitability"
  | "balanced_deal_quality"
  | "section_8_suitability";

/**
 * Every category and the overall score must resolve to one of these rather
 * than a forced/invented number (spec section 14, "Inapplicable categories").
 */
export type ScoreStatus = "scored" | "not_applicable" | "insufficient_data" | "low_confidence";

export interface ScoreRange {
  low: number;
  high: number;
}

export interface CategoryScoreResult {
  category: ScoringCategory;
  status: ScoreStatus;
  /** 0–100. Null whenever status is not "scored"/"low_confidence" — never a fabricated placeholder. */
  score: number | null;
  /** Required alongside the score whenever confidence is low (spec section 29). */
  likelyRange: ScoreRange | null;
  /** 0–1. Combines signal availability AND signal agreement — see scoring/engine.ts. Null when status is "not_applicable" or "insufficient_data". */
  confidence: number | null;
  /** 0–1 fraction of this category's total intended signal weight that was actually available. Null when status is "not_applicable" or (zero-signal) "insufficient_data". */
  evidenceCoverage: number | null;
  /** Short, human-readable reasons behind the score — never fabricated beyond what the inputs support. */
  reasoning: string[];
  /** The exact ScoringRubricConfig.version that produced this score. */
  rubricVersion: string;
}

export interface OverallScoreResult {
  status: ScoreStatus;
  score: number | null;
  likelyRange: ScoreRange | null;
  /** 0–1. See scoring/engine.ts — deliberately NOT just a renormalized average of available categories; also reflects how many categories contributed and their own confidence. */
  confidence: number | null;
  /** 0–1 fraction of the total overall-score weight that came from categories with an actual score. Null only when no category contributed at all. */
  evidenceCoverage: number | null;
  /** Categories that actually contributed a score to this overall figure. */
  contributingCategories: ScoringCategory[];
  /** Categories that did NOT contribute, each with why (its own status). */
  unavailableCategories: { category: ScoringCategory; status: ScoreStatus }[];
  rubricVersion: string;
}

/**
 * Deterministic, cautious-language label derived purely from `overall.score`
 * (see scoring/engine.ts for the exact thresholds). Never implies a
 * guarantee, approval, or certainty.
 */
export type InvestorRecommendationLabel =
  | "Strong candidate"
  | "Worth further review"
  | "Mixed deal"
  | "Higher-risk deal"
  | "Insufficient data";

export interface PropertyScoreReport {
  propertyId: string;
  categories: CategoryScoreResult[];
  overall: OverallScoreResult;
  recommendation: InvestorRecommendationLabel;
  generatedAt: string;
}

/**
 * One category's documented weight/threshold set within a rubric version.
 * The exact formula per category is documented in scoring/rubric.ts, not
 * here — this only carries the tunable numbers a future admin-configurable
 * source (SupabaseRubricSource, not built in Milestone 4) would store.
 */
export interface ScoringCategoryWeightConfig {
  category: ScoringCategory;
  /** Contribution to the overall score, 0–1. Categories excluded from the overall (e.g. section_8_suitability) use 0. */
  weightInOverall: number;
}

export interface ScoringRubricConfig {
  /** e.g. "2026.07-v1" — every score generated under this rubric records this exact string. */
  version: string;
  description: string;
  categories: ScoringCategoryWeightConfig[];
}

/**
 * Small interface the scoring engine depends on instead of a hard-coded
 * table, so a future Supabase-backed source can be swapped in later without
 * touching the engine (Milestone 4 Planning Review Revision 2, section 1.2).
 * Only `CodeDefaultRubricSource` is implemented and used in Milestone 4.
 */
export interface ScoringRubricSource {
  getActiveRubric(): Promise<ScoringRubricConfig>;
}
