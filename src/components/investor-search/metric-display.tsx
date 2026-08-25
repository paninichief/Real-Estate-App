import type { InvestorAnalysisValue } from "@/types/investment-profile";
import type { InvestorFinancialMetricResult } from "@/lib/investor-analysis/calculate-investor-financials";
import type { ScoreRange, ScoreStatus } from "@/types/scoring";
import type { MatchScoreStatus } from "@/types/investor-search";
import { StatusPill } from "./status-pill";
import { INVESTOR_INPUT_STATUS_LABELS, SCORE_STATUS_LABELS, MATCH_SCORE_STATUS_LABELS, FINANCIAL_METRIC_PROVENANCE_LABELS } from "./labels";

/**
 * Honest value-rendering primitives for the investor-search result card
 * (Milestone 4 Part 2 Batch 2). Every one of these follows the same rule
 * already established across the codebase: a missing/unavailable value shows
 * "Not available" (never a fabricated zero), and every mock/assumption/
 * low-confidence value is labeled as such, never presented as a plain,
 * certain number.
 */

/**
 * A FinancialEngine metric result (`{status:"calculated",value}` or
 * `{status:"unavailable",reason}`) — used for monthly cash flow, cap rate,
 * cash-on-cash return, etc. Batch 5A-1b (Finding 5): a "calculated" result
 * carries its own rolled-up `provenance` (reused from
 * `toFinancialEngineInputs`, never re-derived here), rendered as the same
 * `StatusPill` convention `AssumptionValue` already uses — no separate prop
 * needed, since the value and its honesty status travel together on the
 * same `result` object.
 */
export function FinancialMetricValue({
  result,
  format,
}: {
  result: InvestorFinancialMetricResult;
  format: (value: number) => string;
}) {
  if (result.status === "calculated") {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="font-semibold tabular-nums text-navy-900 dark:text-white">{format(result.value)}</span>
        {result.provenance && (
          <StatusPill tone={result.provenance === "estimate_based" ? "warning" : "neutral"}>
            {FINANCIAL_METRIC_PROVENANCE_LABELS[result.provenance]}
          </StatusPill>
        )}
      </span>
    );
  }
  return <span className="text-sm text-ink-600 dark:text-ink-400">Not available</span>;
}

/** An investor-analysis assumption (`InvestorAnalysisValue<number>`, e.g. expected monthly rent) — always paired with its honesty status pill. */
export function AssumptionValue({
  value,
  format,
}: {
  value: InvestorAnalysisValue<number>;
  format: (value: number) => string;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {value.value !== null ? (
        <span className="font-semibold tabular-nums text-navy-900 dark:text-white">{format(value.value)}</span>
      ) : (
        <span className="text-sm text-ink-600 dark:text-ink-400">Not available</span>
      )}
      <StatusPill>{INVESTOR_INPUT_STATUS_LABELS[value.status]}</StatusPill>
    </span>
  );
}

/** A Part 1 category or overall score (0–100, or null) — shows the likely range whenever confidence is low, per spec, and never lets a low-confidence/insufficient-data status read as a plain confident number. */
export function ScoreValue({
  score,
  status,
  likelyRange,
}: {
  score: number | null;
  status: ScoreStatus;
  likelyRange: ScoreRange | null;
}) {
  if (score === null) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-600 dark:text-ink-400">Not available</span>
        <StatusPill tone={status === "insufficient_data" ? "warning" : "neutral"}>{SCORE_STATUS_LABELS[status]}</StatusPill>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-semibold tabular-nums text-navy-900 dark:text-white">{score}</span>
      <StatusPill tone={status === "low_confidence" ? "warning" : "neutral"}>{SCORE_STATUS_LABELS[status]}</StatusPill>
      {status === "low_confidence" && likelyRange && (
        <span className="text-xs text-ink-400">
          (likely {likelyRange.low}–{likelyRange.high})
        </span>
      )}
    </span>
  );
}

/** The investor-search match score — its own separate honesty vocabulary (`MatchScoreStatus`), deliberately not reusing `ScoreStatus`. */
export function MatchScoreValue({
  matchScore,
  matchScoreStatus,
  matchScoreConfidence,
}: {
  matchScore: number | null;
  matchScoreStatus: MatchScoreStatus;
  matchScoreConfidence: number | null;
}) {
  if (matchScore === null) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-600 dark:text-ink-400">Not available</span>
        <StatusPill tone="warning">{MATCH_SCORE_STATUS_LABELS[matchScoreStatus]}</StatusPill>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-semibold tabular-nums text-navy-900 dark:text-white">{matchScore}</span>
      <StatusPill tone={matchScoreStatus === "low_confidence" ? "warning" : "neutral"}>
        {MATCH_SCORE_STATUS_LABELS[matchScoreStatus]}
      </StatusPill>
      {matchScoreConfidence !== null && (
        <span className="text-xs text-ink-400">confidence {Math.round(matchScoreConfidence * 100)}%</span>
      )}
    </span>
  );
}
