import type { ScoringRubricConfig, ScoringRubricSource } from "@/types/scoring";

/**
 * Version string every score generated under this rubric records exactly
 * (see `CategoryScoreResult.rubricVersion` / `OverallScoreResult.rubricVersion`).
 * Bump this whenever a weight, threshold, or formula in `scoring/engine.ts`
 * changes — see docs/SCORING_RUBRIC_V1.md for the full formula documentation
 * this version string refers to.
 */
export const SCORING_RUBRIC_VERSION = "2026.07-v1";

/**
 * The documented v1 investor-scoring rubric (IMPLEMENTATION_PLAN.md
 * Milestone 4 condition: "every formula/weight documented, deterministic
 * application code — not AI-generated, covered by automated tests,
 * administrator-configurable, clearly labeled as an initial rubric").
 *
 * `weightInOverall` is each category's contribution to the Overall Investor
 * Score (scoring/engine.ts's `computeOverallScore`) and sums to 1.0 across
 * the FOUR combinable categories — Cash Flow, Risk, Appreciation, Flip
 * Potential. Beginner Suitability and Balanced Deal Quality carry weight 0
 * on purpose (Batch 4A correction): both are still calculated and displayed
 * as their own standalone category scores, but since they're themselves
 * COMPOSED from Cash Flow/Risk/Appreciation's scores
 * (scoring/engine.ts's `buildBeginnerSuitabilitySignals` /
 * `buildBalancedDealQualitySignals`), giving them their own separate slot in
 * the overall weighting would double-count that same underlying evidence —
 * see docs/SCORING_RUBRIC_V1.md section 4 for the audit that identified
 * this. `section_8_suitability` also carries weight 0 — it always resolves
 * to "not_applicable" in Milestone 4 (the real Section 8 module doesn't
 * exist until Milestone 8).
 *
 * The per-category formulas themselves (which signals feed each category,
 * their own internal weights, and every threshold) live in scoring/engine.ts
 * and are documented in full in docs/SCORING_RUBRIC_V1.md — this file only
 * carries the tunable numbers a future admin-configurable rubric source
 * would store and version.
 */
export const CODE_DEFAULT_RUBRIC: ScoringRubricConfig = {
  version: SCORING_RUBRIC_VERSION,
  description:
    "DealFactor v1 investor scoring rubric — an initial, simplified rubric. " +
    "Every formula, weight, and threshold is documented in docs/SCORING_RUBRIC_V1.md. " +
    "Deterministic application code, not AI-generated.",
  categories: [
    { category: "cash_flow", weightInOverall: 0.35 },
    { category: "risk", weightInOverall: 0.3 },
    { category: "appreciation", weightInOverall: 0.2 },
    { category: "flip_potential", weightInOverall: 0.15 },
    { category: "beginner_suitability", weightInOverall: 0 },
    { category: "balanced_deal_quality", weightInOverall: 0 },
    { category: "section_8_suitability", weightInOverall: 0 },
  ],
};

/**
 * The only `ScoringRubricSource` implementation active in Milestone 4 — the
 * documented v1 rubric above, checked into the repo, always available, and
 * used by every automated test. A future `SupabaseRubricSource` (not built
 * in Milestone 4 — see IMPLEMENTATION_PLAN.md) would implement this same
 * interface and fall back to this class on any read failure.
 */
export class CodeDefaultRubricSource implements ScoringRubricSource {
  async getActiveRubric(): Promise<ScoringRubricConfig> {
    return CODE_DEFAULT_RUBRIC;
  }
}
