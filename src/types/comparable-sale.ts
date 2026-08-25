import type { Address, PropertyCondition, PropertyType } from "./property";

/**
 * Where a `ComparableSale` record came from. "mock_estimate" is the only
 * origin exercised by the active Milestone 4 comps engine; "source_reported"
 * exists so the RentCast-shaped mapper (built and tested, never called — see
 * rentcast-mapper.ts) can produce the same shape once a real provider is
 * approved, without changing this type.
 */
export type ComparableSaleOrigin = "mock_estimate" | "source_reported";

/**
 * A single comparable-sale record, covering every input factor the engine
 * considers (WEBSITE_SPEC.md section 15) plus the per-comp portion of its
 * required output: sale price, price/sqft, distance, sale date, and why it
 * was selected. Aggregate outputs (fair value, likely range, confidence) are
 * NOT here — see `ComparableSalesResult`, since those describe the set as a
 * whole, not any individual sale.
 */
export interface ComparableSale {
  id: string;
  subjectPropertyId: string;
  origin: ComparableSaleOrigin;
  address: Address;
  salePrice: number;
  saleDate: string;
  pricePerSquareFoot: number | null;
  distanceMiles: number;
  propertyType: PropertyType;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFootage: number | null;
  lotSizeSqft: number | null;
  yearBuilt: number | null;
  condition: PropertyCondition | null;
  renovated: boolean | null;
  units: number | null;
  /** Coarse neighborhood-similarity bucket used by the selection engine's scoring. */
  neighborhoodSimilarity: "same" | "adjacent" | "similar_market" | "unknown";
  /** Short, user-facing reasons this comp was selected, e.g. "Same block, sold within 90 days". */
  selectionReasons: string[];
}

/** Coarse, human-facing bucket for how strong a single comp's similarity score is. */
export type ComparableStrength = "strong" | "moderate" | "weak";

/**
 * One comp plus the comparable-sales engine's own computed evaluation of it
 * against a specific subject property. `similarities`/`differences` are
 * engine-computed (not the fixture-authored `comp.selectionReasons`) and
 * double as the "why this comp was selected" explanation required by
 * WEBSITE_SPEC.md section 15.
 */
export interface ScoredComparableSale {
  comp: ComparableSale;
  /** 0–1 weighted-average similarity across every factor with usable data on both sides — renormalized over available factors only (never penalized by missing ones). */
  similarityScore: number;
  /**
   * 0–1 fraction of the TOTAL possible factor weight that was actually
   * available for this comp (i.e. how much of the intended comparison was
   * actually performed) — distinct from `similarityScore`, which only
   * describes how well the available factors matched. A comp that matches
   * perfectly on one or two factors has a high similarityScore but a low
   * evidenceCoverage; both are needed to judge how trustworthy that score is.
   */
  evidenceCoverage: number;
  strength: ComparableStrength;
  /** Plain-language factor comparisons that scored at/above the engine's "similar" threshold. */
  similarities: string[];
  /** Plain-language factor comparisons that scored below the engine's "different" threshold. */
  differences: string[];
  /** Factor keys (e.g. "distance", "bedrooms") that had usable data on both subject and comp. */
  factorsConsidered: string[];
  /** Factor keys skipped because the subject or the comp was missing that data — never treated as a bad value. */
  factorsUnavailable: string[];
}

/** Overall confidence status for a comparable-sales valuation — see engine.ts for exactly how each is reached. */
export type ComparableSalesConfidenceStatus = "confident" | "low_confidence" | "insufficient_data";

/**
 * Aggregate output of the comparable-sales engine for one subject property:
 * the selected, scored comps plus the fair-value estimate they support.
 * Comps may still be selected and shown (with similarity reasoning) even
 * when no dollar valuation could be produced — see `estimatedFairValue`.
 */
export interface ComparableSalesResult {
  subjectPropertyId: string;
  comps: ScoredComparableSale[];
  /** Null whenever the subject's own square footage is unknown or no selected comp has a usable price/sqft — never a raw-sale-price fallback. */
  estimatedFairValue: number | null;
  likelyValueRange: { low: number; high: number } | null;
  /**
   * Identifies which range methodology produced `likelyValueRange`.
   * "v1_heuristic_range" in Milestone 4 always means a fixed ±5%/±12%
   * percentage spread around the estimate (see engine.ts) — an initial,
   * documented heuristic, NOT a statistically validated confidence interval.
   * Null whenever no range was computed.
   */
  rangeMethodology: "v1_heuristic_range" | null;
  /** 0–1. Combines average similarity AND average evidence coverage — see engine.ts. Null only when status is "insufficient_data". */
  confidence: number | null;
  /** 0–1 average `evidenceCoverage` across the comps the valuation was actually based on. Null only when status is "insufficient_data". */
  evidenceCoverage: number | null;
  status: ComparableSalesConfidenceStatus;
}
