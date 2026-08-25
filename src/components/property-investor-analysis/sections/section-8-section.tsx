import type { CategoryScoreResult } from "@/types/scoring";
import { ScoreValue } from "@/components/investor-search/metric-display";

export const SECTION_8_NOT_BUILT_EXPLANATION =
  "Section 8 verification and suitability analysis are not yet built. This page never implies that a property is approved, eligible, tenant-occupied, or inspected for Section 8, and does not calculate payment standards or utility allowances.";

export interface Section8SectionProps {
  /** The `section_8_suitability` category result from the real `PropertyScoreReport` — always `status: "not_applicable"` in Milestone 4, rendered exactly as the engine produced it. */
  section8Suitability: CategoryScoreResult;
}

/** Section 8 section (Milestone 4 Part 3, CP3) — status is hardcoded "Not applicable" (no Section 8 status field exists anywhere on `NormalizedProperty`); suitability renders the real, always-`not_applicable` category result and its own reasoning, never a fabricated verdict. */
export function Section8Section({ section8Suitability }: Section8SectionProps) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <span className="text-xs font-medium uppercase tracking-wide text-ink-400">Status</span>
        <p className="mt-0.5 text-navy-900 dark:text-white">Not applicable</p>
      </div>
      <div>
        <span className="text-xs font-medium uppercase tracking-wide text-ink-400">Suitability</span>
        <div className="mt-0.5">
          <ScoreValue
            score={section8Suitability.score}
            status={section8Suitability.status}
            likelyRange={section8Suitability.likelyRange}
          />
        </div>
      </div>
      {section8Suitability.reasoning.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-ink-600 dark:text-ink-400">
          {section8Suitability.reasoning.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-ink-400">{SECTION_8_NOT_BUILT_EXPLANATION}</p>
    </div>
  );
}
