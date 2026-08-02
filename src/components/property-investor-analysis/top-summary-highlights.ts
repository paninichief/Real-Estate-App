import type { CategoryScoreResult, PropertyScoreReport } from "@/types/scoring";
import type { InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";
import type { ComparableSalesResult } from "@/types/comparable-sale";
import { SCORE_STATUS_LABELS, COMPS_STATUS_LABELS } from "@/components/investor-search/labels";
import { FULL_SCORING_CATEGORY_LABELS, FINANCIAL_METRIC_LABELS, FINANCIAL_METRIC_KEYS } from "./labels";

/**
 * Pure derivation helpers for the Full Investor Analysis top summary's "Main
 * strengths" / "Main risks" / "Missing or low-confidence information" items
 * (Milestone 4 Part 3, CP2). Every function here only ever selects, sorts,
 * or summarizes text/numbers already produced by the approved Part 1
 * engines — no new score, financial value, or comp is computed, and no AI
 * narration is generated. Every input array/object is read, never mutated.
 */

/** Combined into ONE final list item per category — never one item per reasoning line — so "at most 2 items" (below) is a genuine cap on rendered bullets, not just on categories. */
const MAX_REASONING_LINES_PER_ITEM = 2;

function hasNumericScore(category: CategoryScoreResult): category is CategoryScoreResult & { score: number } {
  return category.score !== null;
}

/**
 * The shared eligible-category pool for both strengths and risks — Section 8
 * suitability is always excluded (it's permanently `not_applicable` in
 * Milestone 4, never a genuine strength or risk signal). Prefers categories
 * with `status === "scored"`; falls back to `"low_confidence"` categories
 * only when zero categories are fully scored, so a thin property still gets
 * an honest highlight instead of none at all.
 */
function eligibleCategoriesForHighlights(categories: CategoryScoreResult[]): (CategoryScoreResult & { score: number })[] {
  const candidates = categories.filter((c) => c.category !== "section_8_suitability");
  const scored = candidates.filter((c) => c.status === "scored").filter(hasNumericScore);
  if (scored.length > 0) return scored;
  return candidates.filter((c) => c.status === "low_confidence").filter(hasNumericScore);
}

/** One category's own `reasoning` lines (at most the first 2) joined into a single concise sentence — combining, never new narration or a material rewrite of the engine's own text. */
function combineReasoning(category: CategoryScoreResult & { score: number }): string {
  return category.reasoning.slice(0, MAX_REASONING_LINES_PER_ITEM).join(" ");
}

export interface TopSummaryHighlights {
  strengths: string[];
  risks: string[];
}

/**
 * Deterministic, pure — never mutates `scoreReport` (sorting operates on a
 * spread copy of the eligible pool). Every selected category contributes
 * EXACTLY ONE final item (never more than one, never split across both
 * lists) — CP2-correction: a category can never appear in both "Main
 * strengths" and "Main risks", and neither list can exceed 2 items, by
 * construction of the fixed allocation below rather than by two independent
 * top-2/bottom-2 selections over the same pool (which could overlap or
 * double-count a small pool).
 *
 * Allocation, applied to the eligible pool sorted highest-score-first
 * (ties broken alphabetically by category name):
 *   0 eligible → no strengths, no risks
 *   1 eligible → that one category is the sole strength; no risk
 *   2 eligible → the higher-scoring category is the strength, the lower is the risk
 *   3 eligible → the highest is the strength, the lowest is the risk, the middle is omitted from both
 *   4+ eligible → the top 2 are strengths, the bottom 2 are risks
 */
export function deriveTopSummaryHighlights(scoreReport: PropertyScoreReport): TopSummaryHighlights {
  const eligible = eligibleCategoriesForHighlights(scoreReport.categories);
  const sortedDescending = [...eligible].sort((a, b) => b.score - a.score || a.category.localeCompare(b.category));

  let strengthCategories: (CategoryScoreResult & { score: number })[];
  let riskCategories: (CategoryScoreResult & { score: number })[];

  if (sortedDescending.length === 0) {
    strengthCategories = [];
    riskCategories = [];
  } else if (sortedDescending.length === 1) {
    strengthCategories = [sortedDescending[0]];
    riskCategories = [];
  } else if (sortedDescending.length === 2) {
    strengthCategories = [sortedDescending[0]];
    riskCategories = [sortedDescending[1]];
  } else if (sortedDescending.length === 3) {
    strengthCategories = [sortedDescending[0]];
    riskCategories = [sortedDescending[2]]; // sortedDescending[1] (the middle) is deliberately omitted from both lists
  } else {
    strengthCategories = sortedDescending.slice(0, 2);
    // Worst (lowest-scoring) first, matching a "biggest concern first" reading — the last two entries of the
    // descending sort, reversed, rather than a separately-computed ascending sort over the same pool.
    riskCategories = sortedDescending.slice(-2).reverse();
  }

  return {
    strengths: strengthCategories.map(combineReasoning),
    risks: riskCategories.map(combineReasoning),
  };
}

/**
 * "Missing or low-confidence information" — scans the three places a genuine
 * gap can show up (a category that isn't fully scored, a financial metric
 * the engine marked unavailable with its own reason, or a comps result that
 * isn't fully confident) and returns one concise note per gap, deduplicated.
 * Deliberately NOT a reuse of Investor Search's `notices` — those describe
 * unsupported SEARCH criteria (e.g. a filter that couldn't be evaluated),
 * which has no meaning on a single-property detail page with no search
 * criteria of its own.
 */
export function deriveMissingOrLowConfidenceNotes(input: {
  scoreReport: PropertyScoreReport;
  financials: InvestorFinancialCalculationResults;
  comps: ComparableSalesResult;
}): string[] {
  const notes: string[] = [];

  for (const category of input.scoreReport.categories) {
    if (category.status !== "scored") {
      notes.push(`${FULL_SCORING_CATEGORY_LABELS[category.category]}: ${SCORE_STATUS_LABELS[category.status]}`);
    }
  }

  for (const key of FINANCIAL_METRIC_KEYS) {
    const metric = input.financials[key];
    if (metric.status === "unavailable") {
      notes.push(`${FINANCIAL_METRIC_LABELS[key]}: ${metric.reason}`);
    }
  }

  if (input.comps.status !== "confident") {
    notes.push(`Comparable sales: ${COMPS_STATUS_LABELS[input.comps.status]}`);
  }

  return [...new Set(notes)];
}
