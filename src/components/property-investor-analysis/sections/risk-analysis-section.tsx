import type { CategoryScoreResult } from "@/types/scoring";
import type { InvestorAnalysisValue } from "@/types/investment-profile";
import type { PropertyCondition, PropertyFact } from "@/types/property";
import { ScoreValue, AssumptionValue } from "@/components/investor-search/metric-display";
import { FACT_STATUS_LABELS } from "@/lib/property-data/labels";
import { StatusPill } from "@/components/investor-search/status-pill";

const PROPERTY_CONDITION_LABELS: Record<PropertyCondition, string> = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
};

const NOT_AVAILABLE = "Not available";

export interface RiskAnalysisSectionProps {
  /** The `risk` category result from the real `PropertyScoreReport`. */
  riskCategory: CategoryScoreResult;
  /** One of the risk category's own contributing signals (`RISK_WEIGHTS.condition`, scoring/engine.ts) — shown individually, never recomputed. */
  condition: PropertyFact<PropertyCondition> | undefined;
  /** Another contributing signal (`RISK_WEIGHTS.vacancyAssumption`). */
  vacancyRatePercent: InvestorAnalysisValue<number>;
  /** The third contributing signal (`RISK_WEIGHTS.compsConfidence`) — `comps.confidence`, 0–1. */
  compsConfidence: number | null;
}

/**
 * Risk Analysis section (Milestone 4 Part 3, CP4) — the `risk` category's
 * own score, status, and reasoning, plus the three raw facts that formula
 * actually weighs (condition, vacancy assumption, comps confidence — see
 * `RISK_WEIGHTS` in `scoring/engine.ts`), shown individually and honestly.
 * This is presentation of the SAME inputs the engine already used, not a
 * second, UI-layer risk calculation.
 */
export function RiskAnalysisSection({ riskCategory, condition, vacancyRatePercent, compsConfidence }: RiskAnalysisSectionProps) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div>
        <span className="text-xs font-medium uppercase tracking-wide text-ink-400">Risk score</span>
        <div className="mt-0.5">
          <ScoreValue score={riskCategory.score} status={riskCategory.status} likelyRange={riskCategory.likelyRange} />
        </div>
      </div>

      {riskCategory.reasoning.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-ink-600 dark:text-ink-400">
          {riskCategory.reasoning.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-ink-400">Contributing facts</h4>
        <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-ink-400">Property condition</dt>
            <dd className="mt-0.5">
              {condition?.value != null ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-navy-900 dark:text-white">{PROPERTY_CONDITION_LABELS[condition.value]}</span>
                  <StatusPill>{FACT_STATUS_LABELS[condition.provenance.status]}</StatusPill>
                </span>
              ) : (
                <span className="text-ink-600 dark:text-ink-400">{NOT_AVAILABLE}</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Vacancy assumption</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={vacancyRatePercent} format={(value) => `${value.toFixed(1)}%`} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Comparable-sales confidence</dt>
            <dd className="mt-0.5 text-navy-900 dark:text-white">
              {compsConfidence !== null ? `${Math.round(compsConfidence * 100)}%` : NOT_AVAILABLE}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
