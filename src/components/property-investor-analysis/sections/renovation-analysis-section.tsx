import type { CategoryScoreResult } from "@/types/scoring";
import { ScoreValue } from "@/components/investor-search/metric-display";

export const RENOVATION_ANALYSIS_SCOPE_NOTE =
  "This is a limited heuristic proxy, not a rehab-budget or after-repair-value (ARV) analysis.";

export interface RenovationAnalysisSectionProps {
  /** The `flip_potential` category result — always capped at `low_confidence` at best in Milestone 4 (see `capFlipPotentialCategory`, scoring/engine.ts); its own `reasoning` already includes the engine's `FLIP_POTENTIAL_METHODOLOGY_NOTE` disclosure. */
  flipPotentialCategory: CategoryScoreResult;
}

/**
 * Renovation Analysis section (Milestone 4 Part 3, CP4) — the `flip_potential`
 * category rendered exactly as the engine produced it, including its own
 * built-in methodology disclosure (never re-derived or hidden here). No
 * renovation cost, holding cost, selling cost, or ARV is calculated —
 * that data isn't modeled in Milestone 4.
 */
export function RenovationAnalysisSection({ flipPotentialCategory }: RenovationAnalysisSectionProps) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <span className="text-xs font-medium uppercase tracking-wide text-ink-400">Flip potential</span>
        <div className="mt-0.5">
          <ScoreValue
            score={flipPotentialCategory.score}
            status={flipPotentialCategory.status}
            likelyRange={flipPotentialCategory.likelyRange}
          />
        </div>
      </div>

      {flipPotentialCategory.reasoning.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-ink-600 dark:text-ink-400">
          {flipPotentialCategory.reasoning.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}

      <p className="text-xs text-ink-400">{RENOVATION_ANALYSIS_SCOPE_NOTE}</p>
    </div>
  );
}
