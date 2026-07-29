import type { PropertyScoreReport, ScoringCategory } from "@/types/scoring";
import type { CriterionEvaluation, InvestorSearchCriteria, MatchScoreStatus, SearchMatchReason } from "@/types/investor-search";

/**
 * Deterministic match scoring (IMPLEMENTATION_PLAN.md Milestone 4 Part 2
 * Batch 1, corrected in Batch 1A section D). Reuses Part 1's own category
 * scores rather than inventing a parallel scoring system — `matchScore` is a
 * documented, fixed-weight combination of (a) the property's Overall
 * Investor Score and (b) whichever category scores the search's own
 * wording/strategy emphasized.
 *
 * CONFIDENCE-AWARE FORMULA (Batch 1A section D): the original v1 formula
 * renormalized purely over whichever signals had a score, which let a
 * single thin/low-confidence signal (e.g. Flip Potential, permanently capped
 * at `low_confidence` in Milestone 4 — see scoring/engine.ts) produce a
 * confident-looking match score just by itself. The corrected formula never
 * lets missing evidence disappear invisibly:
 *
 *   1. Intended weights: overall score = `OVERALL_SIGNAL_WEIGHT` (0.4),
 *      emphasized categories combined = `EMPHASIS_SIGNAL_WEIGHT` (0.6),
 *      split evenly across however many categories are emphasized.
 *   2. `evidenceCoverage` = sum of the INTENDED weights for whichever
 *      signals actually have a usable score — NOT renormalized, so a
 *      missing signal visibly shrinks this number instead of vanishing.
 *   3. `rawQuality` = weighted average of the available signals' own SCORES
 *      (0–100), weights renormalized over just those available signals —
 *      this is "how good does the property look, going only by the
 *      evidence that exists."
 *   4. `averageSignalConfidence` = the same renormalized weighted average,
 *      but of the available signals' own CONFIDENCE values (0–1) — "how
 *      much do we actually trust that evidence."
 *   5. `matchScoreConfidence` = `evidenceCoverage * averageSignalConfidence`
 *      — both incompleteness (step 2) AND uncertainty (step 4) reduce this.
 *   6. `matchScore` = `rawQuality * matchScoreConfidence` — a property that
 *      "looks amazing" on one thin, low-confidence signal is deliberately
 *      pulled DOWN toward a modest, honest number, never left at face value.
 *
 * `matchScoreStatus` is a separate, explicit honesty flag on top of that
 * number (see `LOW_CONFIDENCE_THRESHOLD`) so a thin result is never
 * presented as a confident "scored" match even if its shrunken number
 * happens to still look moderately high.
 */

/** Fixed share of matchScore contributed by the Overall Investor Score. */
const OVERALL_SIGNAL_WEIGHT = 0.4;
/** Remaining share, split evenly across every emphasized category that has a real score. */
const EMPHASIS_SIGNAL_WEIGHT = 0.6;
/** A category score at/above this is worth surfacing as a match reason. */
const STRONG_CATEGORY_THRESHOLD = 70;
/** `matchScoreConfidence` below this yields `matchScoreStatus: "low_confidence"` rather than "scored" — deliberately the same 0.5 "as likely wrong as right" bar used informally elsewhere in Milestone 4's honesty language. */
const LOW_CONFIDENCE_THRESHOLD = 0.5;
const MAX_MATCH_REASONS = 3;

/**
 * Maps search intent to the Part 1 scoring category it corresponds to, for
 * ranking purposes. WEBSITE_SPEC.md section 10.7: when no goal is selected
 * at all, default to "balanced_deal_quality" (Best Balanced Deal) — never an
 * arbitrary or empty preference set.
 */
export function deriveEmphasizedCategories(criteria: InvestorSearchCriteria): ScoringCategory[] {
  const categories = new Set<ScoringCategory>();

  if (criteria.lowerRisk) categories.add("risk");
  if (criteria.appreciationFocus) categories.add("appreciation");
  if (criteria.fixAndFlipFocus) categories.add("flip_potential");
  if (criteria.beginnerFriendly) categories.add("beginner_suitability");
  if (
    criteria.positiveCashFlow ||
    criteria.minMonthlyCashFlow !== undefined ||
    criteria.minCapRatePercent !== undefined ||
    criteria.minCashOnCashReturnPercent !== undefined ||
    criteria.longTermRental
  ) {
    categories.add("cash_flow");
  }

  if (categories.size === 0) {
    categories.add("balanced_deal_quality");
  }

  return [...categories];
}

export interface MatchScoreResult {
  matchScore: number | null;
  matchScoreStatus: MatchScoreStatus;
  matchScoreConfidence: number | null;
  matchScoreEvidenceCoverage: number;
}

interface IntendedSignal {
  weight: number;
  /** Null when this signal (overall or one emphasized category) has no usable score for this property. */
  score: number | null;
  /** Null exactly when `score` is null — Part 1 never reports a real score without a real confidence, or vice versa. */
  confidence: number | null;
}

/**
 * Computes the confidence-aware match score described in this file's own
 * doc comment. Never treats a missing signal as zero performance — a
 * missing signal simply isn't in the weighted averages at all, but IS
 * counted (as absent) in `evidenceCoverage`, which is what keeps a single
 * thin signal from producing a falsely confident result.
 */
export function computeMatchScore(scoreReport: PropertyScoreReport, emphasizedCategories: ScoringCategory[]): MatchScoreResult {
  const perCategoryWeight = emphasizedCategories.length > 0 ? EMPHASIS_SIGNAL_WEIGHT / emphasizedCategories.length : 0;

  const intended: IntendedSignal[] = [
    { weight: OVERALL_SIGNAL_WEIGHT, score: scoreReport.overall.score, confidence: scoreReport.overall.confidence },
    ...emphasizedCategories.map((category): IntendedSignal => {
      const found = scoreReport.categories.find((c) => c.category === category);
      return { weight: perCategoryWeight, score: found?.score ?? null, confidence: found?.confidence ?? null };
    }),
  ];

  // Step 2: evidenceCoverage — sum of INTENDED weights actually backed by a real score, never renormalized.
  const matchScoreEvidenceCoverage = intended.reduce((sum, s) => sum + (s.score !== null ? s.weight : 0), 0);

  const available = intended.filter(
    (s): s is { weight: number; score: number; confidence: number } => s.score !== null && s.confidence !== null,
  );

  if (available.length === 0) {
    return { matchScore: null, matchScoreStatus: "insufficient_data", matchScoreConfidence: null, matchScoreEvidenceCoverage };
  }

  const availableWeight = available.reduce((sum, s) => sum + s.weight, 0);
  // Step 3: rawQuality — weighted average of available signals' own scores, renormalized over just those signals.
  const rawQuality = available.reduce((sum, s) => sum + s.weight * s.score, 0) / availableWeight;
  // Step 4: averageSignalConfidence — same renormalized weighting, applied to each signal's own confidence.
  const averageSignalConfidence = available.reduce((sum, s) => sum + s.weight * s.confidence, 0) / availableWeight;
  // Step 5: matchScoreConfidence — incompleteness (evidenceCoverage) AND uncertainty (averageSignalConfidence) both reduce this.
  const matchScoreConfidence = matchScoreEvidenceCoverage * averageSignalConfidence;
  // Step 6: matchScore — a thin, low-confidence signal is pulled down toward an honest number, never left at face value.
  const matchScore = Math.round(Math.max(0, Math.min(100, rawQuality * matchScoreConfidence)));
  const matchScoreStatus: MatchScoreStatus = matchScoreConfidence < LOW_CONFIDENCE_THRESHOLD ? "low_confidence" : "scored";

  return { matchScore, matchScoreStatus, matchScoreConfidence, matchScoreEvidenceCoverage };
}

const HARD_FILTER_KEYS = new Set([
  "location",
  "maxPrice",
  "minPrice",
  "bedrooms",
  "bathrooms",
  "propertyType",
  "unitCount",
  "multifamily",
  "occupancy",
  "minMonthlyCashFlow",
  "minCapRatePercent",
  "minCashOnCashReturnPercent",
  "minInvestorScore",
]);

function criterionReasonText(key: string, criteria: InvestorSearchCriteria): string | undefined {
  switch (key) {
    case "location":
      return "Located in Detroit";
    case "maxPrice":
      return criteria.maxPrice !== undefined ? `Priced at or under $${criteria.maxPrice.toLocaleString()}` : undefined;
    case "minPrice":
      return criteria.minPrice !== undefined ? `Priced at or above $${criteria.minPrice.toLocaleString()}` : undefined;
    case "bedrooms":
      return criteria.bedrooms !== undefined ? `Has at least ${criteria.bedrooms} bedrooms` : undefined;
    case "bathrooms":
      return criteria.bathrooms !== undefined ? `Has at least ${criteria.bathrooms} bathrooms` : undefined;
    case "propertyType":
      return "Matches the requested property type";
    case "unitCount":
      return criteria.unitCount !== undefined ? `${criteria.unitCount}-unit property` : undefined;
    case "multifamily":
      return "Multifamily (2–4 units)";
    case "occupancy":
      return criteria.occupancy === "occupied" ? "Confirmed tenant-occupied" : criteria.occupancy === "vacant" ? "Confirmed vacant" : undefined;
    case "minMonthlyCashFlow":
      return criteria.minMonthlyCashFlow !== undefined
        ? `Monthly cash flow at or above $${criteria.minMonthlyCashFlow.toLocaleString()}`
        : undefined;
    case "minCapRatePercent":
      return criteria.minCapRatePercent !== undefined ? `Cap rate at or above ${criteria.minCapRatePercent}%` : undefined;
    case "minCashOnCashReturnPercent":
      return criteria.minCashOnCashReturnPercent !== undefined
        ? `Cash-on-cash return at or above ${criteria.minCashOnCashReturnPercent}%`
        : undefined;
    case "minInvestorScore":
      return criteria.minInvestorScore !== undefined ? `Overall investor score at or above ${criteria.minInvestorScore}` : undefined;
    default:
      return undefined;
  }
}

const CATEGORY_REASON_TEXT: Partial<Record<ScoringCategory, string>> = {
  cash_flow: "Strong cash flow",
  risk: "Lower risk profile",
  appreciation: "Strong appreciation potential",
  flip_potential: "Strong flip potential",
  beginner_suitability: "Beginner-friendly",
  balanced_deal_quality: "Well-balanced deal",
};

/**
 * Up to 3 deterministic reasons, in priority order: (1) real hard-filter
 * matches, (2) strong (≥70) emphasized-category scores, (3) a strong overall
 * score as a fallback. Never fabricated up to a fixed count — a property
 * with nothing qualifying returns fewer (or zero) reasons.
 */
export function buildMatchReasons(
  scoreReport: PropertyScoreReport,
  criteria: InvestorSearchCriteria,
  emphasizedCategories: ScoringCategory[],
  appliedCriteria: CriterionEvaluation[],
): SearchMatchReason[] {
  const reasons: SearchMatchReason[] = [];
  const seen = new Set<string>();

  function push(text: string | undefined) {
    if (!text || seen.has(text) || reasons.length >= MAX_MATCH_REASONS) return;
    seen.add(text);
    reasons.push({ text });
  }

  for (const c of appliedCriteria) {
    if (reasons.length >= MAX_MATCH_REASONS) break;
    if (!HARD_FILTER_KEYS.has(c.key) || c.detail === "did not match") continue;
    push(criterionReasonText(c.key, criteria));
  }

  for (const category of emphasizedCategories) {
    if (reasons.length >= MAX_MATCH_REASONS) break;
    const found = scoreReport.categories.find((c) => c.category === category);
    // Batch 1A section D: a category pinned at `low_confidence` (e.g. Flip
    // Potential, permanently capped in Milestone 4 — see scoring/engine.ts)
    // must never be described as definitively "strong," no matter its score.
    if (found?.status === "scored" && found.score !== null && found.score >= STRONG_CATEGORY_THRESHOLD) {
      push(CATEGORY_REASON_TEXT[category]);
    }
  }

  if (
    reasons.length < MAX_MATCH_REASONS &&
    scoreReport.overall.status === "scored" &&
    scoreReport.overall.score !== null &&
    scoreReport.overall.score >= STRONG_CATEGORY_THRESHOLD
  ) {
    push(`Strong overall investor score (${scoreReport.overall.score})`);
  }

  return reasons;
}
