import type { NormalizedProperty, PropertyCondition, PropertyType } from "@/types/property";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import type { ComparableSalesResult } from "@/types/comparable-sale";
import type {
  CategoryScoreResult,
  InvestorRecommendationLabel,
  OverallScoreResult,
  PropertyScoreReport,
  ScoreRange,
  ScoreStatus,
  ScoringCategory,
  ScoringRubricConfig,
  ScoringRubricSource,
} from "@/types/scoring";
import type { InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";
import { CodeDefaultRubricSource } from "./rubric";

/**
 * Deterministic v1 investor scoring engine (IMPLEMENTATION_PLAN.md Milestone
 * 4 Part 1 / WEBSITE_SPEC.md sections 13–14). Every formula, weight, and
 * threshold in this file is documented in full in docs/SCORING_RUBRIC_V1.md.
 * Pure functions only — no I/O, no randomness, no AI. `asOfDate` defaults to
 * the current time in production but is always injected by tests, exactly
 * like the comparable-sales engine (`@/lib/comparable-sales/engine.ts`),
 * whose "evidence coverage" and "combined confidence" pattern this engine
 * deliberately reuses for consistency:
 *
 *   - Each category is built from a documented list of independent
 *     SIGNALS, each with a fixed weight (summing to 1.0 per category).
 *   - A signal is either available (both required inputs present and
 *     usable) or not — never scored as a bad/zero value when unavailable.
 *   - A category's raw score is the weighted average of AVAILABLE signals
 *     only, renormalized over just those signals' weights (never diluted
 *     by missing ones).
 *   - `evidenceCoverage` = the sum of available signal weights (0–1 fraction
 *     of the category's total intended signal weight) — a separate metric
 *     from the score itself, exactly as in the comps engine.
 *   - `confidence` = evidenceCoverage × consistency, where consistency
 *     measures how much the available signals agree with each other. This
 *     is deliberately NOT just evidenceCoverage alone — a category scored
 *     from two wildly disagreeing signals is less trustworthy than one
 *     scored from two agreeing signals, even at equal coverage.
 *
 * BATCH 4A CORRECTIONS (see docs/SCORING_RUBRIC_V1.md section 4 and the
 * Milestone 4 Part 1 scoring audit that identified these):
 *   1. Flip Potential can never report status "scored" — it is capped at
 *      "low_confidence" at best, because its v1 signal set has no
 *      renovation/holding/selling-cost or ARV data at all (see
 *      `capFlipPotentialCategory`).
 *   2. Appreciation's `propertyAge` weight was reduced from 0.5 to 0.3 (and
 *      `compsValueGap` raised to 0.7) — age alone (0.3) now falls below
 *      MIN_CATEGORY_EVIDENCE_COVERAGE and can never alone produce a scored
 *      Appreciation result.
 *   3. Beginner Suitability and Balanced Deal Quality — both COMPOSED from
 *      Cash Flow/Risk/Appreciation's own scores — no longer carry any
 *      weight in the Overall Investor Score (`OVERALL_CONTRIBUTING_CATEGORIES`
 *      now lists only Cash Flow, Risk, Appreciation, Flip Potential). They
 *      remain fully calculated and displayed as standalone category scores.
 */

// ---------------------------------------------------------------------------
// Documented thresholds — every number below is named and explained.
// ---------------------------------------------------------------------------

/** Below this evidence-coverage fraction, a category (or the overall score) is "insufficient_data" rather than a low-confidence number. */
const MIN_CATEGORY_EVIDENCE_COVERAGE = 0.34;
/** Below this combined confidence (and at/above the coverage floor), a category is "low_confidence" rather than "scored". */
const LOW_CONFIDENCE_THRESHOLD = 0.5;
/** +/- points (on the 0–100 scale) around a "scored" category/overall score's likely range. */
const SCORE_RANGE_SPREAD_SCORED = 5;
/** +/- points around a "low_confidence" category/overall score's likely range — wider, reflecting the weaker basis. */
const SCORE_RANGE_SPREAD_LOW_CONFIDENCE = 12;

/** Overall-score-specific: below this evidence coverage, the overall is "insufficient_data". Same value as the category floor for consistency. */
const MIN_OVERALL_EVIDENCE_COVERAGE = MIN_CATEGORY_EVIDENCE_COVERAGE;
/**
 * Overall-score-specific: even when combined confidence clears
 * LOW_CONFIDENCE_THRESHOLD, the overall can never be "scored" (only
 * "low_confidence" at best) unless at least this many of the four combinable
 * categories (Batch 4A: Cash Flow, Risk, Appreciation, Flip Potential —
 * see OVERALL_CONTRIBUTING_CATEGORIES) actually contributed. This is the
 * explicit guard against renormalizing a very small set of available
 * categories into a falsely confident overall score.
 */
const MIN_OVERALL_CONTRIBUTING_CATEGORIES = 3;

/** Overall-score boundaries for the deterministic recommendation label — see `recommendationFor`. */
const RECOMMENDATION_THRESHOLDS = {
  strongCandidate: 75,
  worthFurtherReview: 55,
  mixedDeal: 35,
} as const;

// Per-category signal weights (each set sums to exactly 1.0 — asserted by a
// test). Referenced by the `build*Signals` functions below.
const CASH_FLOW_WEIGHTS = { monthlyCashFlow: 0.7, cashOnCashReturn: 0.3 } as const;
const RISK_WEIGHTS = { condition: 0.3, compsConfidence: 0.4, vacancyAssumption: 0.3 } as const;
/**
 * Batch 4A: propertyAge reduced from 0.5 to 0.3 (compsValueGap raised to
 * 0.7) — property age is an unvalidated v1 heuristic proxy for appreciation
 * potential (no established causal relationship), while compsValueGap is
 * market-grounded. 0.3 is deliberately below MIN_CATEGORY_EVIDENCE_COVERAGE
 * (0.34), so age alone can never produce a scored Appreciation result.
 */
const APPRECIATION_WEIGHTS = { compsValueGap: 0.7, propertyAge: 0.3 } as const;
const FLIP_POTENTIAL_WEIGHTS = { compsValueGap: 0.6, condition: 0.4 } as const;
const BEGINNER_SUITABILITY_WEIGHTS = { riskCategory: 0.5, cashFlowCategory: 0.3, propertyComplexity: 0.2 } as const;
const BALANCED_DEAL_QUALITY_WEIGHTS = { cashFlowCategory: 0.4, riskCategory: 0.3, appreciationCategory: 0.3 } as const;

/** Exposed for tests that need to assert the per-category weight configuration directly. */
export const SCORING_SIGNAL_WEIGHTS = {
  cash_flow: CASH_FLOW_WEIGHTS,
  risk: RISK_WEIGHTS,
  appreciation: APPRECIATION_WEIGHTS,
  flip_potential: FLIP_POTENTIAL_WEIGHTS,
  beginner_suitability: BEGINNER_SUITABILITY_WEIGHTS,
  balanced_deal_quality: BALANCED_DEAL_QUALITY_WEIGHTS,
} as const;

/** Exposed for tests that need to assert against the engine's thresholds directly. */
export const SCORING_THRESHOLDS = {
  minCategoryEvidenceCoverage: MIN_CATEGORY_EVIDENCE_COVERAGE,
  lowConfidenceThreshold: LOW_CONFIDENCE_THRESHOLD,
  scoreRangeSpreadScored: SCORE_RANGE_SPREAD_SCORED,
  scoreRangeSpreadLowConfidence: SCORE_RANGE_SPREAD_LOW_CONFIDENCE,
  minOverallEvidenceCoverage: MIN_OVERALL_EVIDENCE_COVERAGE,
  minOverallContributingCategories: MIN_OVERALL_CONTRIBUTING_CATEGORIES,
  recommendation: RECOMMENDATION_THRESHOLDS,
} as const;

// Category-formula constants (each documented individually in docs/SCORING_RUBRIC_V1.md).
const CASH_FLOW_FLOOR_MONTHLY = -200;
const CASH_FLOW_CEILING_MONTHLY = 600;
const COC_FLOOR_PERCENT = 0;
const COC_CEILING_PERCENT = 12;
const VACANCY_RISK_CEILING_PERCENT = 20;
const APPRECIATION_GAP_FLOOR_PERCENT = -10;
const APPRECIATION_GAP_CEILING_PERCENT = 20;
const APPRECIATION_AGE_CEILING_YEARS = 100;
const FLIP_GAP_FLOOR_PERCENT = 0;
const FLIP_GAP_CEILING_PERCENT = 25;

const CONDITION_RISK_SCORE: Record<PropertyCondition, number> = { poor: 0, fair: 33, good: 67, excellent: 100 };
const CONDITION_FLIP_SCORE: Record<PropertyCondition, number> = { poor: 100, fair: 67, good: 33, excellent: 0 };
const PROPERTY_COMPLEXITY_SCORE: Partial<Record<PropertyType, number>> = {
  single_family: 100,
  condo: 100,
  townhouse: 100,
  duplex: 70,
  triplex: 50,
  fourplex: 30,
};

// ---------------------------------------------------------------------------
// Shared signal machinery
// ---------------------------------------------------------------------------

interface Signal {
  key: string;
  weight: number;
  available: boolean;
  /** 0–100. Only meaningful when `available` is true. */
  score: number;
  /** Only meaningful when `available` is true. */
  reasoning: string;
}

function unavailableSignal(key: string, weight: number): Signal {
  return { key, weight, available: false, score: 0, reasoning: "" };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, n));
}

/** Linearly maps `value` from [floor, ceiling] to [0, 100], clamped at both ends. Works whether floor < ceiling or floor > ceiling. */
function linearScoreScale(value: number, floor: number, ceiling: number): number {
  if (floor === ceiling) return 100;
  return clampScore(((value - floor) / (ceiling - floor)) * 100);
}

interface CombinedSignals {
  score: number | null;
  evidenceCoverage: number;
  confidence: number | null;
  reasoning: string[];
}

/**
 * Combines a category's signals into a raw score, evidence coverage, and
 * confidence. Returns `score: null` (and `confidence: null`) when zero
 * signals were available — callers turn that into "insufficient_data".
 */
function combineSignals(signals: Signal[]): CombinedSignals {
  const available = signals.filter((s) => s.available);
  const evidenceCoverage = available.reduce((sum, s) => sum + s.weight, 0);

  if (available.length === 0) {
    return { score: null, evidenceCoverage: 0, confidence: null, reasoning: [] };
  }

  const rawScore = available.reduce((sum, s) => sum + s.weight * s.score, 0) / evidenceCoverage;
  const scores = available.map((s) => s.score);
  const spread = Math.max(...scores) - Math.min(...scores);
  // A single available signal is trivially "consistent with itself".
  const consistency = available.length > 1 ? clamp01(1 - spread / 100) : 1;
  const confidence = clamp01(evidenceCoverage * consistency);

  return { score: rawScore, evidenceCoverage, confidence, reasoning: available.map((s) => s.reasoning) };
}

function insufficientDataCategory(
  category: ScoringCategory,
  rubricVersion: string,
  evidenceCoverage: number | null,
  reasoning: string[],
): CategoryScoreResult {
  return { category, status: "insufficient_data", score: null, likelyRange: null, confidence: null, evidenceCoverage, reasoning, rubricVersion };
}

function notApplicableCategory(category: ScoringCategory, rubricVersion: string, reasoning: string): CategoryScoreResult {
  return {
    category,
    status: "not_applicable",
    score: null,
    likelyRange: null,
    confidence: null,
    evidenceCoverage: null,
    reasoning: [reasoning],
    rubricVersion,
  };
}

function rangeAround(score: number, spread: number): ScoreRange {
  return { low: clampScore(score - spread), high: clampScore(score + spread) };
}

/** Turns a category's signals into its final, honestly-labeled CategoryScoreResult. */
function finalizeCategoryScore(category: ScoringCategory, signals: Signal[], rubricVersion: string): CategoryScoreResult {
  const combined = combineSignals(signals);

  if (combined.score === null) {
    return insufficientDataCategory(category, rubricVersion, null, [
      "No usable data was available for this category.",
    ]);
  }

  if (combined.evidenceCoverage < MIN_CATEGORY_EVIDENCE_COVERAGE) {
    return insufficientDataCategory(category, rubricVersion, combined.evidenceCoverage, [
      `Only ${Math.round(combined.evidenceCoverage * 100)}% of this category's intended signals were available — not enough to produce a defensible score.`,
      ...combined.reasoning,
    ]);
  }

  const status: ScoreStatus = combined.confidence! < LOW_CONFIDENCE_THRESHOLD ? "low_confidence" : "scored";
  const spread = status === "scored" ? SCORE_RANGE_SPREAD_SCORED : SCORE_RANGE_SPREAD_LOW_CONFIDENCE;
  const score = Math.round(clampScore(combined.score));

  return {
    category,
    status,
    score,
    likelyRange: rangeAround(score, spread),
    confidence: combined.confidence,
    evidenceCoverage: combined.evidenceCoverage,
    reasoning: combined.reasoning,
    rubricVersion,
  };
}

// ---------------------------------------------------------------------------
// Category signal builders
// ---------------------------------------------------------------------------

function buildCashFlowSignals(financials: InvestorFinancialCalculationResults): Signal[] {
  const monthlyCashFlow: Signal =
    financials.monthlyCashFlow.status === "calculated"
      ? {
          key: "monthlyCashFlow",
          weight: CASH_FLOW_WEIGHTS.monthlyCashFlow,
          available: true,
          score: linearScoreScale(financials.monthlyCashFlow.value, CASH_FLOW_FLOOR_MONTHLY, CASH_FLOW_CEILING_MONTHLY),
          reasoning: `Monthly cash flow: $${Math.round(financials.monthlyCashFlow.value)}.`,
        }
      : unavailableSignal("monthlyCashFlow", CASH_FLOW_WEIGHTS.monthlyCashFlow);

  const cashOnCashReturn: Signal =
    financials.cashOnCashReturn.status === "calculated"
      ? {
          key: "cashOnCashReturn",
          weight: CASH_FLOW_WEIGHTS.cashOnCashReturn,
          available: true,
          score: linearScoreScale(financials.cashOnCashReturn.value * 100, COC_FLOOR_PERCENT, COC_CEILING_PERCENT),
          reasoning: `Cash-on-cash return: ${(financials.cashOnCashReturn.value * 100).toFixed(1)}%.`,
        }
      : unavailableSignal("cashOnCashReturn", CASH_FLOW_WEIGHTS.cashOnCashReturn);

  return [monthlyCashFlow, cashOnCashReturn];
}

function buildRiskSignals(
  property: NormalizedProperty,
  profile: PropertyInvestmentProfile,
  comps: ComparableSalesResult,
): Signal[] {
  const conditionValue = property.condition?.value ?? null;
  const condition: Signal =
    conditionValue !== null
      ? {
          key: "condition",
          weight: RISK_WEIGHTS.condition,
          available: true,
          score: CONDITION_RISK_SCORE[conditionValue],
          reasoning: `Reported condition: ${conditionValue}.`,
        }
      : unavailableSignal("condition", RISK_WEIGHTS.condition);

  const compsConfidence: Signal =
    comps.confidence !== null
      ? {
          key: "compsConfidence",
          weight: RISK_WEIGHTS.compsConfidence,
          available: true,
          score: clampScore(comps.confidence * 100),
          reasoning: `Comparable-sales confidence: ${Math.round(comps.confidence * 100)}%.`,
        }
      : unavailableSignal("compsConfidence", RISK_WEIGHTS.compsConfidence);

  const vacancyValue = profile.vacancyRatePercent.value;
  const vacancyAssumption: Signal =
    vacancyValue !== null
      ? {
          key: "vacancyAssumption",
          weight: RISK_WEIGHTS.vacancyAssumption,
          available: true,
          score: 100 - linearScoreScale(vacancyValue, 0, VACANCY_RISK_CEILING_PERCENT),
          reasoning: `Assumed vacancy rate: ${vacancyValue}%.`,
        }
      : unavailableSignal("vacancyAssumption", RISK_WEIGHTS.vacancyAssumption);

  return [condition, compsConfidence, vacancyAssumption];
}

function computeCompsValueGapPercent(property: NormalizedProperty, comps: ComparableSalesResult): number | null {
  const price = property.price.value;
  if (price === null || price <= 0 || comps.estimatedFairValue === null) return null;
  return ((comps.estimatedFairValue - price) / price) * 100;
}

function buildAppreciationSignals(property: NormalizedProperty, comps: ComparableSalesResult, asOfDate: Date): Signal[] {
  const gapPercent = computeCompsValueGapPercent(property, comps);
  const compsValueGap: Signal =
    gapPercent !== null
      ? {
          key: "compsValueGap",
          weight: APPRECIATION_WEIGHTS.compsValueGap,
          available: true,
          score: linearScoreScale(gapPercent, APPRECIATION_GAP_FLOOR_PERCENT, APPRECIATION_GAP_CEILING_PERCENT),
          reasoning: `Comps-implied value vs. price: ${gapPercent.toFixed(1)}%.`,
        }
      : unavailableSignal("compsValueGap", APPRECIATION_WEIGHTS.compsValueGap);

  const yearBuilt = property.yearBuilt.value;
  const propertyAge: Signal =
    yearBuilt !== null
      ? (() => {
          const age = asOfDate.getUTCFullYear() - yearBuilt;
          return {
            key: "propertyAge",
            weight: APPRECIATION_WEIGHTS.propertyAge,
            available: true,
            score: 100 - linearScoreScale(age, 0, APPRECIATION_AGE_CEILING_YEARS),
            reasoning: `Approximate age: ${age} years.`,
          };
        })()
      : unavailableSignal("propertyAge", APPRECIATION_WEIGHTS.propertyAge);

  return [compsValueGap, propertyAge];
}

function buildFlipPotentialSignals(property: NormalizedProperty, comps: ComparableSalesResult): Signal[] {
  const gapPercent = computeCompsValueGapPercent(property, comps);
  const compsValueGap: Signal =
    gapPercent !== null
      ? {
          key: "compsValueGap",
          weight: FLIP_POTENTIAL_WEIGHTS.compsValueGap,
          available: true,
          score: linearScoreScale(gapPercent, FLIP_GAP_FLOOR_PERCENT, FLIP_GAP_CEILING_PERCENT),
          reasoning: `Comps-implied value vs. price: ${gapPercent.toFixed(1)}%.`,
        }
      : unavailableSignal("compsValueGap", FLIP_POTENTIAL_WEIGHTS.compsValueGap);

  const conditionValue = property.condition?.value ?? null;
  const condition: Signal =
    conditionValue !== null
      ? {
          key: "condition",
          weight: FLIP_POTENTIAL_WEIGHTS.condition,
          available: true,
          score: CONDITION_FLIP_SCORE[conditionValue],
          reasoning: `Reported condition: ${conditionValue}.`,
        }
      : unavailableSignal("condition", FLIP_POTENTIAL_WEIGHTS.condition);

  return [compsValueGap, condition];
}

/**
 * Batch 4A correction: Flip Potential's v1 signal set (comps value gap +
 * condition) has no renovation cost, holding cost, selling cost, or
 * after-repair value (ARV) data at all — dimensions WEBSITE_SPEC.md's flip
 * analysis requires. Even with both signals fully available and in perfect
 * agreement (evidenceCoverage 1.0, consistency 1.0), the category is
 * incapable of representing real flip economics, so it must never report
 * "scored" here. This caps status at "low_confidence" — never upgrading a
 * status, only ever downgrading "scored" — while preserving the computed
 * score and evidenceCoverage exactly (the underlying signals ARE real
 * partial evidence, just incomplete), and widening the likely range to the
 * low-confidence spread to match the forced status.
 */
const FLIP_POTENTIAL_METHODOLOGY_NOTE =
  "Flip potential is capped at low confidence in Milestone 4 v1: renovation costs, holding costs, selling costs, and after-repair value (ARV) are not yet modeled.";

function capFlipPotentialCategory(result: CategoryScoreResult): CategoryScoreResult {
  if (result.score === null) {
    // insufficient_data — no score exists to caveat.
    return result;
  }

  const withCaveat: CategoryScoreResult = {
    ...result,
    reasoning: [...result.reasoning, FLIP_POTENTIAL_METHODOLOGY_NOTE],
  };

  if (result.status !== "scored") {
    // Already "low_confidence" — no status/confidence/range change needed, just the caveat above.
    return withCaveat;
  }

  return {
    ...withCaveat,
    status: "low_confidence",
    confidence: result.confidence !== null ? Math.min(result.confidence, LOW_CONFIDENCE_THRESHOLD) : result.confidence,
    likelyRange: rangeAround(result.score, SCORE_RANGE_SPREAD_LOW_CONFIDENCE),
  };
}

function buildBeginnerSuitabilitySignals(
  riskCategory: CategoryScoreResult,
  cashFlowCategory: CategoryScoreResult,
  property: NormalizedProperty,
): Signal[] {
  const riskSignal: Signal =
    riskCategory.score !== null
      ? {
          key: "riskCategory",
          weight: BEGINNER_SUITABILITY_WEIGHTS.riskCategory,
          available: true,
          score: riskCategory.score,
          reasoning: `Risk category score: ${riskCategory.score}.`,
        }
      : unavailableSignal("riskCategory", BEGINNER_SUITABILITY_WEIGHTS.riskCategory);

  const cashFlowSignal: Signal =
    cashFlowCategory.score !== null
      ? {
          key: "cashFlowCategory",
          weight: BEGINNER_SUITABILITY_WEIGHTS.cashFlowCategory,
          available: true,
          score: cashFlowCategory.score,
          reasoning: `Cash flow category score: ${cashFlowCategory.score}.`,
        }
      : unavailableSignal("cashFlowCategory", BEGINNER_SUITABILITY_WEIGHTS.cashFlowCategory);

  const propertyType = property.propertyType.value;
  const complexityScore = propertyType !== null ? PROPERTY_COMPLEXITY_SCORE[propertyType] : undefined;
  const propertyComplexity: Signal =
    complexityScore !== undefined
      ? {
          key: "propertyComplexity",
          weight: BEGINNER_SUITABILITY_WEIGHTS.propertyComplexity,
          available: true,
          score: complexityScore,
          reasoning: `Property type: ${propertyType}.`,
        }
      : unavailableSignal("propertyComplexity", BEGINNER_SUITABILITY_WEIGHTS.propertyComplexity);

  return [riskSignal, cashFlowSignal, propertyComplexity];
}

function buildBalancedDealQualitySignals(
  cashFlowCategory: CategoryScoreResult,
  riskCategory: CategoryScoreResult,
  appreciationCategory: CategoryScoreResult,
): Signal[] {
  const cashFlowSignal: Signal =
    cashFlowCategory.score !== null
      ? {
          key: "cashFlowCategory",
          weight: BALANCED_DEAL_QUALITY_WEIGHTS.cashFlowCategory,
          available: true,
          score: cashFlowCategory.score,
          reasoning: `Cash flow category score: ${cashFlowCategory.score}.`,
        }
      : unavailableSignal("cashFlowCategory", BALANCED_DEAL_QUALITY_WEIGHTS.cashFlowCategory);

  const riskSignal: Signal =
    riskCategory.score !== null
      ? {
          key: "riskCategory",
          weight: BALANCED_DEAL_QUALITY_WEIGHTS.riskCategory,
          available: true,
          score: riskCategory.score,
          reasoning: `Risk category score: ${riskCategory.score}.`,
        }
      : unavailableSignal("riskCategory", BALANCED_DEAL_QUALITY_WEIGHTS.riskCategory);

  const appreciationSignal: Signal =
    appreciationCategory.score !== null
      ? {
          key: "appreciationCategory",
          weight: BALANCED_DEAL_QUALITY_WEIGHTS.appreciationCategory,
          available: true,
          score: appreciationCategory.score,
          reasoning: `Appreciation category score: ${appreciationCategory.score}.`,
        }
      : unavailableSignal("appreciationCategory", BALANCED_DEAL_QUALITY_WEIGHTS.appreciationCategory);

  return [cashFlowSignal, riskSignal, appreciationSignal];
}

// ---------------------------------------------------------------------------
// Overall score and recommendation
// ---------------------------------------------------------------------------

/**
 * The four categories that can ever contribute to the Overall Investor
 * Score (Batch 4A). Section 8 is excluded because it's always
 * "not_applicable". Beginner Suitability and Balanced Deal Quality are
 * excluded because they're themselves COMPOSED from these same four
 * categories' scores (see `buildBeginnerSuitabilitySignals` /
 * `buildBalancedDealQualitySignals`) — giving them their own overall weight
 * would double-count that evidence. They remain fully calculated and
 * displayed as standalone category scores; they just don't feed back into
 * the overall figure.
 */
const OVERALL_CONTRIBUTING_CATEGORIES: ScoringCategory[] = ["cash_flow", "risk", "appreciation", "flip_potential"];

function computeOverallScore(categories: CategoryScoreResult[], rubric: ScoringRubricConfig, rubricVersion: string): OverallScoreResult {
  const weightByCategory = new Map(rubric.categories.map((c) => [c.category, c.weightInOverall]));
  const combinable = categories.filter((c) => OVERALL_CONTRIBUTING_CATEGORIES.includes(c.category));
  const contributing = combinable.filter((c) => c.score !== null);
  const unavailableCategories = categories
    .filter((c) => c.score === null)
    .map((c) => ({ category: c.category, status: c.status }));

  if (contributing.length === 0) {
    return {
      status: "insufficient_data",
      score: null,
      likelyRange: null,
      confidence: null,
      evidenceCoverage: null,
      contributingCategories: [],
      unavailableCategories,
      rubricVersion,
    };
  }

  const evidenceCoverage = contributing.reduce((sum, c) => sum + (weightByCategory.get(c.category) ?? 0), 0);
  const rawScore =
    contributing.reduce((sum, c) => sum + (weightByCategory.get(c.category) ?? 0) * (c.score as number), 0) /
    evidenceCoverage;
  const averageCategoryConfidence = contributing.reduce((sum, c) => sum + (c.confidence ?? 0), 0) / contributing.length;
  const confidence = clamp01(evidenceCoverage * averageCategoryConfidence);

  let status: ScoreStatus;
  if (evidenceCoverage < MIN_OVERALL_EVIDENCE_COVERAGE) {
    status = "insufficient_data";
  } else if (contributing.length < MIN_OVERALL_CONTRIBUTING_CATEGORIES || confidence < LOW_CONFIDENCE_THRESHOLD) {
    // Explicitly gated on category COUNT, not just the coverage/confidence
    // math — this is what stops two or three high-scoring categories from
    // being renormalized into a falsely "confident" overall score.
    status = "low_confidence";
  } else {
    status = "scored";
  }

  if (status === "insufficient_data") {
    return {
      status,
      score: null,
      likelyRange: null,
      confidence: null,
      evidenceCoverage,
      contributingCategories: contributing.map((c) => c.category),
      unavailableCategories,
      rubricVersion,
    };
  }

  const spread = status === "scored" ? SCORE_RANGE_SPREAD_SCORED : SCORE_RANGE_SPREAD_LOW_CONFIDENCE;
  const score = Math.round(clampScore(rawScore));

  return {
    status,
    score,
    likelyRange: rangeAround(score, spread),
    confidence,
    evidenceCoverage,
    contributingCategories: contributing.map((c) => c.category),
    unavailableCategories,
    rubricVersion,
  };
}

/**
 * Deterministic recommendation label, derived ONLY from `overall.score`.
 * Deliberately cautious language — never "guaranteed," "certain," or
 * "approved." See docs/SCORING_RUBRIC_V1.md for the exact boundaries.
 * Exported so tests can assert the exact boundary values directly, without
 * needing to reverse-engineer a full six-category weighted score to hit
 * them.
 */
export function recommendationFor(overall: OverallScoreResult): InvestorRecommendationLabel {
  if (overall.score === null) return "Insufficient data";
  if (overall.score >= RECOMMENDATION_THRESHOLDS.strongCandidate) return "Strong candidate";
  if (overall.score >= RECOMMENDATION_THRESHOLDS.worthFurtherReview) return "Worth further review";
  if (overall.score >= RECOMMENDATION_THRESHOLDS.mixedDeal) return "Mixed deal";
  return "Higher-risk deal";
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export interface ScorePropertyOptions {
  /** Reference date used for age-based signals. Defaults to now; tests always inject a fixed value. */
  asOfDate?: Date;
  /** Defaults to `CodeDefaultRubricSource` — the only source active in Milestone 4. */
  rubricSource?: ScoringRubricSource;
}

/**
 * Scores one property using only NormalizedProperty facts, its
 * PropertyInvestmentProfile, already-calculated FinancialEngine outputs, and
 * a ComparableSalesResult — never inventing a financial value of its own.
 * Section 8 suitability always returns "not_applicable" (see module doc
 * comment). See docs/SCORING_RUBRIC_V1.md for the full formula
 * documentation.
 */
export async function scoreProperty(
  property: NormalizedProperty,
  profile: PropertyInvestmentProfile,
  financials: InvestorFinancialCalculationResults,
  comps: ComparableSalesResult,
  options: ScorePropertyOptions = {},
): Promise<PropertyScoreReport> {
  const rubricSource = options.rubricSource ?? new CodeDefaultRubricSource();
  const rubric = await rubricSource.getActiveRubric();
  const rubricVersion = rubric.version;
  const asOfDate = options.asOfDate ?? new Date();

  const cashFlow = finalizeCategoryScore("cash_flow", buildCashFlowSignals(financials), rubricVersion);
  const risk = finalizeCategoryScore("risk", buildRiskSignals(property, profile, comps), rubricVersion);
  const appreciation = finalizeCategoryScore(
    "appreciation",
    buildAppreciationSignals(property, comps, asOfDate),
    rubricVersion,
  );
  const flipPotential = capFlipPotentialCategory(
    finalizeCategoryScore("flip_potential", buildFlipPotentialSignals(property, comps), rubricVersion),
  );
  const beginnerSuitability = finalizeCategoryScore(
    "beginner_suitability",
    buildBeginnerSuitabilitySignals(risk, cashFlow, property),
    rubricVersion,
  );
  const balancedDealQuality = finalizeCategoryScore(
    "balanced_deal_quality",
    buildBalancedDealQualitySignals(cashFlow, risk, appreciation),
    rubricVersion,
  );
  const section8Suitability = notApplicableCategory(
    "section_8_suitability",
    rubricVersion,
    "Section 8 suitability analysis is not built until a later milestone.",
  );

  const categories: CategoryScoreResult[] = [
    cashFlow,
    risk,
    appreciation,
    flipPotential,
    beginnerSuitability,
    balancedDealQuality,
    section8Suitability,
  ];

  const overall = computeOverallScore(categories, rubric, rubricVersion);
  const recommendation = recommendationFor(overall);

  return {
    propertyId: property.id,
    categories,
    overall,
    recommendation,
    generatedAt: asOfDate.toISOString(),
  };
}
