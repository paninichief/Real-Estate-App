import { SectionUnavailable } from "../section-unavailable";

export const ENVIRONMENTAL_RISK_REASON =
  "Flood, wildfire, earthquake, contamination, and other environmental-risk data are not currently modeled. This absence of data does not indicate low risk.";

/** Honest-unavailable section (Milestone 4 Part 3, CP3) — no environmental-risk field exists anywhere in the type system; explicitly does not let missing data read as "low risk". */
export function EnvironmentalRiskSection() {
  return <SectionUnavailable reason={ENVIRONMENTAL_RISK_REASON} />;
}
