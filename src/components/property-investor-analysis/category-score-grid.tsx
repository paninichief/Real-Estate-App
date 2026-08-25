import type { CategoryScoreResult } from "@/types/scoring";
import { ScoreValue } from "@/components/investor-search/metric-display";
import { FULL_SCORING_CATEGORY_LABELS, FULL_SCORING_CATEGORIES } from "./labels";

export interface CategoryScoreGridProps {
  /** The full `PropertyScoreReport.categories` array — always all 7 `ScoringCategory` entries. */
  categories: CategoryScoreResult[];
}

/**
 * All 7 category scores (Milestone 4 Part 3, CP4; WEBSITE_SPEC.md section
 * 8.6 "Category scores") — unlike Quick View's curated 6-category subset
 * (`QUICK_VIEW_SCORING_CATEGORIES`), this renders every category, including
 * `section_8_suitability` (always "Not applicable" in Milestone 4). Every
 * value comes straight from the real `scoreProperty()` output via the
 * existing `ScoreValue` component — no scoring formula, weight, or category
 * is invented here.
 */
export function CategoryScoreGrid({ categories }: CategoryScoreGridProps) {
  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {FULL_SCORING_CATEGORIES.map((category) => {
        const result = categories.find((c) => c.category === category);
        return (
          <div key={category}>
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">{FULL_SCORING_CATEGORY_LABELS[category]}</dt>
            <dd className="mt-0.5">
              {result ? (
                <>
                  <ScoreValue score={result.score} status={result.status} likelyRange={result.likelyRange} />
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-400">
                    {result.confidence !== null && <span>Confidence {Math.round(result.confidence * 100)}%</span>}
                    <span>Rubric {result.rubricVersion}</span>
                  </div>
                </>
              ) : (
                // Defensive fallback only — `scoreProperty()` always returns all 7 categories.
                <span className="text-sm text-ink-600 dark:text-ink-400">Not available</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
