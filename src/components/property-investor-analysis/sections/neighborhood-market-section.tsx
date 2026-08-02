import { SectionUnavailable } from "../section-unavailable";

export const NEIGHBORHOOD_MARKET_REASON =
  "Neighborhood, crime, school, walkability, and broader market data are not modeled in Milestone 4.";

/** Honest-unavailable section (Milestone 4 Part 3, CP3) — no neighborhood/crime/school/walkability/market field exists anywhere in the type system; never invents a neighborhood conclusion. */
export function NeighborhoodMarketSection() {
  return <SectionUnavailable reason={NEIGHBORHOOD_MARKET_REASON} />;
}
