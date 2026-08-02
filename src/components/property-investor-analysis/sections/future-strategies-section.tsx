import { SectionUnavailable } from "../section-unavailable";

export const FUTURE_STRATEGIES_REASON =
  "Future-strategy analysis is not modeled in Milestone 4 — no refinance, hold, sell, BRRRR, or conversion recommendation is generated.";

/** Honest-unavailable section (Milestone 4 Part 3, CP3) — no future-strategy engine exists yet; never invents a strategy recommendation. */
export function FutureStrategiesSection() {
  return <SectionUnavailable reason={FUTURE_STRATEGIES_REASON} />;
}
