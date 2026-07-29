import type { NormalizedProperty, PropertyCondition } from "@/types/property";
import type {
  ComparableSale,
  ComparableSalesConfidenceStatus,
  ComparableSalesResult,
  ComparableStrength,
  ScoredComparableSale,
} from "@/types/comparable-sale";

/**
 * Deterministic comparable-sales selection and valuation engine
 * (IMPLEMENTATION_PLAN.md Milestone 4 Part 1 / WEBSITE_SPEC.md section 15).
 * Pure functions only — no I/O, no randomness, no wall-clock dependency
 * unless the caller omits `asOfDate` (see `ComparableSalesEngineOptions`).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * HOW THE SIMILARITY SCORE IS COMPUTED
 * ─────────────────────────────────────────────────────────────────────────
 * Each comp is scored against the subject on up to nine independent factors.
 * Every factor produces a 0–1 score AND an "available" flag. A factor is
 * only "available" when both the subject and the comp report usable data
 * for it — otherwise it is excluded entirely, not scored as 0. The overall
 * similarityScore is the weighted average of only the AVAILABLE factors,
 * with weights renormalized over just those factors:
 *
 *   similarityScore = Σ(weight_i * score_i) / Σ(weight_i)   for available i
 *
 * This is what "ignore only the unavailable comparison factor" means in
 * practice: a comp missing lot size is never penalized as though its lot
 * were a bad match — the lot-size weight simply doesn't participate.
 *
 * FACTOR_WEIGHTS below sum to exactly 1.0 (asserted by a test) so the
 * renormalized average behaves predictably when every factor is available.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * EVIDENCE COVERAGE — WHY SIMILARITY SCORE ALONE ISN'T ENOUGH
 * ─────────────────────────────────────────────────────────────────────────
 * Renormalizing over only the available factors (above) has a side effect:
 * a comp that only has data for one or two high-weight factors (say,
 * propertyType + distance) can score a similarityScore near 1.0 despite
 * almost nothing having actually been compared. `evidenceCoverage` is the
 * separate, second metric that catches this:
 *
 *   evidenceCoverage = Σ(weight_i)   for available i   (i.e. the same
 *                                     totalWeight used to renormalize
 *                                     similarityScore, exposed directly)
 *
 * similarityScore never changes because of this — it still only reflects
 * how well the AVAILABLE factors matched, per "continue excluding missing
 * factors from the similarity-quality calculation." evidenceCoverage is
 * reported alongside it as an independent signal of how MUCH was actually
 * compared, and confidence (below) is a function of both.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * HOW SELECTION AND VALUATION WORK
 * ─────────────────────────────────────────────────────────────────────────
 * 1. Every supplied comp is scored (see above) — similarityScore AND
 *    evidenceCoverage.
 * 2. Comps are ranked by similarityScore descending; ties are broken by
 *    comp.id ascending, so the result never depends on input array order.
 * 3. The top MAX_SELECTED_COMPS are selected and always shown (with their
 *    similarity reasoning), independent of whether a dollar valuation
 *    can be produced below.
 * 4. If the SUBJECT's own square footage is unknown, no price-per-square-
 *    foot valuation is attempted at all: estimatedFairValue, likelyValueRange,
 *    confidence, and evidenceCoverage are all null and status is
 *    "insufficient_data" — there is no honest basis for a per-sqft dollar
 *    estimate without knowing the subject's own size, so this case does NOT
 *    fall back to a comp's raw sale price.
 * 5. Otherwise, each selected comp that itself has a usable
 *    `pricePerSquareFoot` contributes:
 *      estimate = comp.pricePerSquareFoot * subject.squareFootage
 *    Selected comps WITHOUT a usable pricePerSquareFoot are still shown in
 *    `comps`, just excluded from the valuation math below (never
 *    backfilled with the comp's raw sale price, for the same honesty
 *    reason as step 4). If none of the selected comps can contribute an
 *    estimate, the valuation is "insufficient_data" too.
 * 6. The fair-value estimate is those per-comp estimates weighted by each
 *    contributing comp's own similarityScore (a more similar comp counts
 *    more):
 *      estimatedFairValue = Σ(estimate_i * similarity_i) / Σ(similarity_i)
 * 7. Confidence status considers THREE things: how many comps contributed,
 *    their average similarity, and their average evidence coverage:
 *    - 0 contributing comps -> "insufficient_data", no estimate, no range.
 *    - 1 contributing comp  -> always "low_confidence"; confidence is
 *                  min(similarityScore * evidenceCoverage, SINGLE_COMP_MAX_CONFIDENCE)
 *                  — capped regardless of how similar that one comp is,
 *                  because a single data point is never presented as
 *                  reliable.
 *    - 2+ contributing comps -> confidence = averageSimilarity *
 *                  averageEvidenceCoverage (a combined, multiplicative
 *                  metric: low coverage drags confidence down even when
 *                  similarity is high, and vice versa). "confident" only
 *                  when BOTH that combined confidence meets
 *                  CONFIDENT_COMBINED_CONFIDENCE_THRESHOLD AND
 *                  averageEvidenceCoverage meets
 *                  MINIMUM_EVIDENCE_COVERAGE_FOR_CONFIDENT; otherwise
 *                  "low_confidence." This is how a comp set that matches
 *                  well but on very little actual data — or a set of
 *                  weak/dissimilar comps — both honestly lower confidence
 *                  rather than being hidden.
 * 8. The likely-value range is +/- RANGE_SPREAD_CONFIDENT (confident) or
 *    +/- RANGE_SPREAD_LOW_CONFIDENCE (low_confidence) around the estimate.
 *    This is a fixed-percentage v1 heuristic (see `rangeMethodology` on the
 *    result), NOT a statistically validated confidence interval.
 */

// ---------------------------------------------------------------------------
// Documented constants — every number below is named and explained so no
// adjustment in this file is "unexplained."
// ---------------------------------------------------------------------------

/** Beyond this distance, a comp's distance-similarity score bottoms out at 0. */
const MAX_DISTANCE_MILES = 2;
/** Beyond this many days since sale, a comp's recency-similarity score bottoms out at 0. */
const MAX_RECENCY_DAYS = 180;
/** Beyond this bedroom-count difference, the bedroom factor bottoms out at 0. */
const MAX_BEDROOM_DELTA = 3;
/** Beyond this bathroom-count difference, the bathroom factor bottoms out at 0. */
const MAX_BATHROOM_DELTA = 2;
/** Beyond this square-footage percentage difference, the sqft factor bottoms out at 0. */
const MAX_SQFT_PCT_DIFF = 0.3;
/** Beyond this lot-size percentage difference, the lot-size factor bottoms out at 0 (wider tolerance than sqft — lots vary more). */
const MAX_LOT_PCT_DIFF = 0.5;
/** Beyond this year-built difference, the age factor bottoms out at 0. */
const MAX_YEAR_BUILT_DELTA = 50;

const CONDITION_ORDINAL: Record<PropertyCondition, number> = { poor: 0, fair: 1, good: 2, excellent: 3 };

/** Per-factor weight in the overall similarity score. Must sum to 1.0 — enforced by a test. */
const FACTOR_WEIGHTS = {
  propertyType: 0.2,
  distance: 0.15,
  recency: 0.1,
  bedrooms: 0.1,
  bathrooms: 0.1,
  squareFootage: 0.15,
  lotSize: 0.05,
  yearBuilt: 0.05,
  condition: 0.1,
} as const;

/** A factor scoring at/above this is surfaced as a "similarity." */
const SIMILAR_THRESHOLD = 0.7;
/** A factor scoring below this is surfaced as a "difference." Scores in between are neither — a moderate match isn't worth calling out either way. */
const DIFFERENT_THRESHOLD = 0.4;

/** Overall similarityScore at/above this is labeled "strong." */
const STRONG_THRESHOLD = 0.7;
/** Overall similarityScore at/above this (and below STRONG_THRESHOLD) is labeled "moderate"; anything lower is "weak." */
const MODERATE_THRESHOLD = 0.4;

/** At most this many comps are selected, even if more are supplied. */
const MAX_SELECTED_COMPS = 3;
/** With 2+ contributing comps, confidence (averageSimilarity * averageEvidenceCoverage) must reach this for the result to be "confident." */
const CONFIDENT_COMBINED_CONFIDENCE_THRESHOLD = 0.55;
/**
 * With 2+ contributing comps, average evidenceCoverage must ALSO reach this
 * for the result to be "confident" — an explicit, separate floor so a
 * high-similarity-but-low-coverage set (e.g. every comp only comparable on
 * propertyType + distance) can never qualify as confident purely because
 * the multiplicative confidence formula happened to clear its threshold.
 */
const MINIMUM_EVIDENCE_COVERAGE_FOR_CONFIDENT = 0.5;
/** A single comp can never report a confidence above this, no matter how similar or well-covered it is — one data point is never "reliable." */
const SINGLE_COMP_MAX_CONFIDENCE = 0.4;

/** +/- range width around the estimate when status is "confident." Fixed v1 heuristic — see `rangeMethodology` on the result. */
const RANGE_SPREAD_CONFIDENT = 0.05;
/** +/- range width around the estimate when status is "low_confidence" (wider, reflecting the weaker basis). Fixed v1 heuristic — see `rangeMethodology` on the result. */
const RANGE_SPREAD_LOW_CONFIDENCE = 0.12;

// ---------------------------------------------------------------------------
// Factor evaluation
// ---------------------------------------------------------------------------

interface FactorEvaluation {
  key: string;
  weight: number;
  available: boolean;
  /** Only meaningful when `available` is true. */
  score: number;
  /** Plain-language description of the comparison; only meaningful when `available` is true. */
  description: string;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function linearDecay(delta: number, max: number): number {
  return clamp01(1 - Math.abs(delta) / max);
}

function unavailable(key: string, weight: number): FactorEvaluation {
  return { key, weight, available: false, score: 0, description: "" };
}

function formatPropertyType(type: string): string {
  return type.replace(/_/g, " ");
}

function propertyTypeFactor(subject: NormalizedProperty, comp: ComparableSale): FactorEvaluation {
  const key = "propertyType";
  const weight = FACTOR_WEIGHTS.propertyType;
  const subjectType = subject.propertyType.value;
  if (subjectType === null) return unavailable(key, weight);

  const match = subjectType === comp.propertyType;
  return {
    key,
    weight,
    available: true,
    score: match ? 1 : 0,
    description: match
      ? `Same property type (${formatPropertyType(comp.propertyType)})`
      : `Different property type (subject is ${formatPropertyType(subjectType)}, comp is ${formatPropertyType(comp.propertyType)})`,
  };
}

function distanceFactor(comp: ComparableSale): FactorEvaluation {
  const key = "distance";
  const weight = FACTOR_WEIGHTS.distance;
  return {
    key,
    weight,
    available: true,
    score: linearDecay(comp.distanceMiles, MAX_DISTANCE_MILES),
    description: `${comp.distanceMiles} miles away`,
  };
}

function recencyFactor(comp: ComparableSale, asOfDate: Date): FactorEvaluation {
  const key = "recency";
  const weight = FACTOR_WEIGHTS.recency;
  const saleTime = new Date(comp.saleDate).getTime();
  const daysSinceSale = Math.round((asOfDate.getTime() - saleTime) / (1000 * 60 * 60 * 24));
  return {
    key,
    weight,
    available: true,
    score: linearDecay(daysSinceSale, MAX_RECENCY_DAYS),
    description: `Sold ${daysSinceSale} days ago`,
  };
}

function bedroomsFactor(subject: NormalizedProperty, comp: ComparableSale): FactorEvaluation {
  const key = "bedrooms";
  const weight = FACTOR_WEIGHTS.bedrooms;
  const subjectBeds = subject.bedrooms.value;
  if (subjectBeds === null || comp.bedrooms === null) return unavailable(key, weight);

  const delta = subjectBeds - comp.bedrooms;
  return {
    key,
    weight,
    available: true,
    score: linearDecay(delta, MAX_BEDROOM_DELTA),
    description:
      delta === 0
        ? `Same bedroom count (${comp.bedrooms})`
        : `${comp.bedrooms} bedrooms vs. subject's ${subjectBeds}`,
  };
}

function bathroomsFactor(subject: NormalizedProperty, comp: ComparableSale): FactorEvaluation {
  const key = "bathrooms";
  const weight = FACTOR_WEIGHTS.bathrooms;
  const subjectBaths = subject.bathrooms.value;
  if (subjectBaths === null || comp.bathrooms === null) return unavailable(key, weight);

  const delta = subjectBaths - comp.bathrooms;
  return {
    key,
    weight,
    available: true,
    score: linearDecay(delta, MAX_BATHROOM_DELTA),
    description:
      delta === 0
        ? `Same bathroom count (${comp.bathrooms})`
        : `${comp.bathrooms} bathrooms vs. subject's ${subjectBaths}`,
  };
}

function squareFootageFactor(subject: NormalizedProperty, comp: ComparableSale): FactorEvaluation {
  const key = "squareFootage";
  const weight = FACTOR_WEIGHTS.squareFootage;
  const subjectSqft = subject.squareFootage.value;
  if (subjectSqft === null || subjectSqft === 0 || comp.squareFootage === null) {
    return unavailable(key, weight);
  }

  const pctDiff = Math.abs(subjectSqft - comp.squareFootage) / subjectSqft;
  return {
    key,
    weight,
    available: true,
    score: clamp01(1 - pctDiff / MAX_SQFT_PCT_DIFF),
    description: `${comp.squareFootage} sq ft vs. subject's ${subjectSqft} sq ft`,
  };
}

function lotSizeFactor(subject: NormalizedProperty, comp: ComparableSale): FactorEvaluation {
  const key = "lotSize";
  const weight = FACTOR_WEIGHTS.lotSize;
  const subjectLot = subject.lotSizeSqft.value;
  if (subjectLot === null || subjectLot === 0 || comp.lotSizeSqft === null) {
    return unavailable(key, weight);
  }

  const pctDiff = Math.abs(subjectLot - comp.lotSizeSqft) / subjectLot;
  return {
    key,
    weight,
    available: true,
    score: clamp01(1 - pctDiff / MAX_LOT_PCT_DIFF),
    description: `${comp.lotSizeSqft} sq ft lot vs. subject's ${subjectLot} sq ft lot`,
  };
}

function yearBuiltFactor(subject: NormalizedProperty, comp: ComparableSale): FactorEvaluation {
  const key = "yearBuilt";
  const weight = FACTOR_WEIGHTS.yearBuilt;
  const subjectYear = subject.yearBuilt.value;
  if (subjectYear === null || comp.yearBuilt === null) return unavailable(key, weight);

  const delta = subjectYear - comp.yearBuilt;
  return {
    key,
    weight,
    available: true,
    score: linearDecay(delta, MAX_YEAR_BUILT_DELTA),
    description: delta === 0 ? `Same build year (${comp.yearBuilt})` : `Built ${comp.yearBuilt} vs. subject's ${subjectYear}`,
  };
}

function conditionFactor(subject: NormalizedProperty, comp: ComparableSale): FactorEvaluation {
  const key = "condition";
  const weight = FACTOR_WEIGHTS.condition;
  const subjectCondition = subject.condition?.value ?? null;
  if (subjectCondition === null || comp.condition === null) return unavailable(key, weight);

  const delta = CONDITION_ORDINAL[subjectCondition] - CONDITION_ORDINAL[comp.condition];
  return {
    key,
    weight,
    available: true,
    score: linearDecay(delta, 3),
    description:
      delta === 0
        ? `Same reported condition (${comp.condition})`
        : `Condition reported as ${comp.condition} vs. subject's ${subjectCondition}`,
  };
}

function evaluateFactors(subject: NormalizedProperty, comp: ComparableSale, asOfDate: Date): FactorEvaluation[] {
  return [
    propertyTypeFactor(subject, comp),
    distanceFactor(comp),
    recencyFactor(comp, asOfDate),
    bedroomsFactor(subject, comp),
    bathroomsFactor(subject, comp),
    squareFootageFactor(subject, comp),
    lotSizeFactor(subject, comp),
    yearBuiltFactor(subject, comp),
    conditionFactor(subject, comp),
  ];
}

interface CombinedFactors {
  similarityScore: number;
  /** Fraction (0–1) of the total possible factor weight that was actually available — see the module doc comment's "EVIDENCE COVERAGE" section. */
  evidenceCoverage: number;
  similarities: string[];
  differences: string[];
  factorsConsidered: string[];
  factorsUnavailable: string[];
}

function combineFactors(evaluations: FactorEvaluation[]): CombinedFactors {
  const available = evaluations.filter((e) => e.available);
  const unavailableFactors = evaluations.filter((e) => !e.available);
  // Total possible weight is 1.0 (FACTOR_WEIGHTS sums to 1.0 — asserted by a
  // test), so this sum IS the 0–1 evidence-coverage fraction directly.
  const totalWeight = available.reduce((sum, e) => sum + e.weight, 0);

  const similarityScore =
    totalWeight > 0 ? available.reduce((sum, e) => sum + e.weight * e.score, 0) / totalWeight : 0;

  return {
    similarityScore,
    evidenceCoverage: totalWeight,
    similarities: available.filter((e) => e.score >= SIMILAR_THRESHOLD).map((e) => e.description),
    differences: available.filter((e) => e.score < DIFFERENT_THRESHOLD).map((e) => e.description),
    factorsConsidered: available.map((e) => e.key),
    factorsUnavailable: unavailableFactors.map((e) => e.key),
  };
}

function strengthFor(similarityScore: number): ComparableStrength {
  if (similarityScore >= STRONG_THRESHOLD) return "strong";
  if (similarityScore >= MODERATE_THRESHOLD) return "moderate";
  return "weak";
}

function scoreComparable(subject: NormalizedProperty, comp: ComparableSale, asOfDate: Date): ScoredComparableSale {
  const combined = combineFactors(evaluateFactors(subject, comp, asOfDate));
  return {
    comp,
    similarityScore: combined.similarityScore,
    evidenceCoverage: combined.evidenceCoverage,
    strength: strengthFor(combined.similarityScore),
    similarities: combined.similarities,
    differences: combined.differences,
    factorsConsidered: combined.factorsConsidered,
    factorsUnavailable: combined.factorsUnavailable,
  };
}

// ---------------------------------------------------------------------------
// Valuation
// ---------------------------------------------------------------------------

/**
 * A per-square-foot estimate for one comp, or `null` when the comp itself
 * has no usable pricePerSquareFoot. Deliberately has NO fallback to
 * `comp.salePrice`: mixing a per-sqft-derived number with a raw sale price
 * in the same weighted average would be methodologically inconsistent, and
 * a comp that can't honestly contribute a per-sqft estimate is simply
 * excluded from the valuation math (it can still be shown in `comps`).
 */
function estimateFromComp(subjectSqft: number, comp: ComparableSale): number | null {
  if (comp.pricePerSquareFoot === null) return null;
  return comp.pricePerSquareFoot * subjectSqft;
}

interface Valuation {
  estimatedFairValue: number | null;
  likelyValueRange: { low: number; high: number } | null;
  rangeMethodology: "v1_heuristic_range" | null;
  confidence: number | null;
  evidenceCoverage: number | null;
  status: ComparableSalesConfidenceStatus;
}

const NO_VALUATION: Valuation = {
  estimatedFairValue: null,
  likelyValueRange: null,
  rangeMethodology: null,
  confidence: null,
  evidenceCoverage: null,
  status: "insufficient_data",
};

/**
 * Computes the dollar valuation from the already-selected, already-scored
 * comps. Requires the subject's own square footage as a plain number —
 * callers must check `subject.squareFootage.value` themselves and skip
 * calling this entirely (returning `NO_VALUATION`) when it's null, per the
 * module doc comment's step 4.
 */
function computeValuation(subjectSqft: number, selected: ScoredComparableSale[]): Valuation {
  // Only comps with their own usable pricePerSquareFoot can honestly
  // contribute a per-sqft estimate — see estimateFromComp's doc comment.
  const contributing = selected
    .map((scored) => ({ scored, estimate: estimateFromComp(subjectSqft, scored.comp) }))
    .filter((entry): entry is { scored: ScoredComparableSale; estimate: number } => entry.estimate !== null);

  if (contributing.length === 0) {
    return NO_VALUATION;
  }

  const totalSimilarity = contributing.reduce((sum, { scored }) => sum + scored.similarityScore, 0);
  const weightedEstimate =
    totalSimilarity > 0
      ? contributing.reduce((sum, { scored, estimate }) => sum + estimate * scored.similarityScore, 0) /
        totalSimilarity
      : contributing.reduce((sum, { estimate }) => sum + estimate, 0) / contributing.length;

  let confidence: number;
  let evidenceCoverage: number;
  let status: ComparableSalesConfidenceStatus;

  if (contributing.length === 1) {
    const only = contributing[0].scored;
    evidenceCoverage = only.evidenceCoverage;
    // A single comp is never presented as reliable, however similar or
    // well-covered it is.
    confidence = Math.min(only.similarityScore * only.evidenceCoverage, SINGLE_COMP_MAX_CONFIDENCE);
    status = "low_confidence";
  } else {
    const averageSimilarity = totalSimilarity / contributing.length;
    evidenceCoverage =
      contributing.reduce((sum, { scored }) => sum + scored.evidenceCoverage, 0) / contributing.length;
    // Multiplicative: low coverage drags confidence down even when
    // similarity is high, and vice versa — see the module doc comment's
    // "HOW SELECTION AND VALUATION WORK" step 7.
    confidence = averageSimilarity * evidenceCoverage;
    status =
      confidence >= CONFIDENT_COMBINED_CONFIDENCE_THRESHOLD &&
      evidenceCoverage >= MINIMUM_EVIDENCE_COVERAGE_FOR_CONFIDENT
        ? "confident"
        : "low_confidence";
  }

  const spread = status === "confident" ? RANGE_SPREAD_CONFIDENT : RANGE_SPREAD_LOW_CONFIDENCE;

  return {
    estimatedFairValue: Math.round(weightedEstimate),
    likelyValueRange: {
      low: Math.round(weightedEstimate * (1 - spread)),
      high: Math.round(weightedEstimate * (1 + spread)),
    },
    rangeMethodology: "v1_heuristic_range",
    confidence,
    evidenceCoverage,
    status,
  };
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export interface ComparableSalesEngineOptions {
  /**
   * Reference date recency is measured against. Defaults to the current
   * time in production use; automated tests always pass a fixed value so
   * results stay deterministic regardless of when the test runs.
   */
  asOfDate?: Date;
}

/**
 * Selects, scores, ranks, and values comparable sales for one subject
 * property. Pure and deterministic for a given (subject, comps, asOfDate)
 * input — the result never depends on the order `availableComps` is
 * supplied in. See the module doc comment above for the exact formulas.
 */
export function evaluateComparableSales(
  subject: NormalizedProperty,
  availableComps: ComparableSale[],
  options: ComparableSalesEngineOptions = {},
): ComparableSalesResult {
  if (availableComps.length === 0) {
    return { subjectPropertyId: subject.id, comps: [], ...NO_VALUATION };
  }

  const asOfDate = options.asOfDate ?? new Date();
  const scored = availableComps.map((comp) => scoreComparable(subject, comp, asOfDate));

  // Deterministic ranking: highest similarity first; ties broken by comp id
  // ascending, so the result never depends on the input array's order.
  const ranked = [...scored].sort((a, b) => {
    if (b.similarityScore !== a.similarityScore) return b.similarityScore - a.similarityScore;
    return a.comp.id.localeCompare(b.comp.id);
  });

  const selected = ranked.slice(0, MAX_SELECTED_COMPS);

  // Comps are always selected and shown with their similarity reasoning —
  // but a dollar valuation requires knowing the subject's own square
  // footage. Without it there is no honest per-sqft basis, so the result
  // stays insufficient_data (never falling back to a comp's raw sale price).
  const subjectSqft = subject.squareFootage.value;
  const valuation =
    subjectSqft !== null && subjectSqft > 0 ? computeValuation(subjectSqft, selected) : NO_VALUATION;

  return {
    subjectPropertyId: subject.id,
    comps: selected,
    ...valuation,
  };
}

/** Exposed for tests that need to assert the weight configuration itself, not just its effects. */
export const COMPARABLE_SALES_FACTOR_WEIGHTS = FACTOR_WEIGHTS;
/** Exposed for tests that need to assert against the confidence thresholds directly, not just their effects. */
export const COMPARABLE_SALES_CONFIDENCE_THRESHOLDS = {
  confidentCombinedConfidence: CONFIDENT_COMBINED_CONFIDENCE_THRESHOLD,
  minimumEvidenceCoverageForConfident: MINIMUM_EVIDENCE_COVERAGE_FOR_CONFIDENT,
  singleCompMaxConfidence: SINGLE_COMP_MAX_CONFIDENCE,
} as const;
