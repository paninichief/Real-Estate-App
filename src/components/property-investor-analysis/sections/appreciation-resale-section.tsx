import type { CategoryScoreResult } from "@/types/scoring";
import { ScoreValue } from "@/components/investor-search/metric-display";

export const RESALE_OUTLOOK_CAVEAT =
  "Resale outlook is based on the same appreciation signal above — a dedicated resale-cost and timeline model isn't built yet.";

export interface AppreciationResaleSectionProps {
  /** The `appreciation` category result — reused for both this section's own concept AND (top summary) the "Resale outlook" bullet, per the approved decision that no separate resale score is created. */
  appreciationCategory: CategoryScoreResult;
}

/**
 * Appreciation and Resale section (Milestone 4 Part 3, CP4) — one section
 * for both spec sub-concepts, since no dedicated resale-cost/timeline data
 * exists in Milestone 4. The `appreciation` category is rendered once, with
 * an explicit caveat that resale outlook reuses it rather than an
 * independently computed score.
 */
export function AppreciationResaleSection({ appreciationCategory }: AppreciationResaleSectionProps) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <span className="text-xs font-medium uppercase tracking-wide text-ink-400">Appreciation potential</span>
        <div className="mt-0.5">
          <ScoreValue
            score={appreciationCategory.score}
            status={appreciationCategory.status}
            likelyRange={appreciationCategory.likelyRange}
          />
        </div>
      </div>

      {appreciationCategory.reasoning.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-ink-600 dark:text-ink-400">
          {appreciationCategory.reasoning.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}

      <p className="text-xs text-ink-400">{RESALE_OUTLOOK_CAVEAT}</p>
    </div>
  );
}
