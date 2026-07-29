import { describe, it, expect } from "vitest";
import {
  evaluateComparableSales,
  COMPARABLE_SALES_FACTOR_WEIGHTS,
  COMPARABLE_SALES_CONFIDENCE_THRESHOLDS,
} from "@/lib/comparable-sales/engine";
import { getMockComparableSales } from "@/lib/comparable-sales/fixtures";
import { MockFixtureAdapter } from "@/lib/property-data/mock-fixture-adapter";
import type { ComparableSale } from "@/types/comparable-sale";
import type { NormalizedProperty, PropertyCondition, PropertyFact, PropertyType } from "@/types/property";

/** Fixed reference date so every test is deterministic regardless of when it runs. */
const ASOF = new Date("2026-07-28T00:00:00.000Z");

function fact<T>(value: T | null): PropertyFact<T> {
  return {
    value,
    sourceValues: [],
    provenance: {
      status: value === null ? "not_available" : "confirmed",
      source: value === null ? null : "mock",
      retrievedAt: value === null ? null : "2026-01-01T00:00:00.000Z",
      confidence: null,
      selectionRule: value === null ? "no_data" : "single_source",
      selectionExplanation: "test fixture",
    },
  };
}

function buildSubject(overrides: {
  id?: string;
  propertyType?: PropertyType | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  squareFootage?: number | null;
  lotSizeSqft?: number | null;
  yearBuilt?: number | null;
  condition?: PropertyCondition | null;
} = {}): NormalizedProperty {
  return {
    id: overrides.id ?? "test-subject",
    address: fact({
      line1: "1 Test St",
      city: "Testville",
      state: "MI",
      zip: "00000",
      formatted: "1 Test St, Testville, MI 00000",
    }),
    propertyType: fact(overrides.propertyType === undefined ? "single_family" : overrides.propertyType),
    bedrooms: fact(overrides.bedrooms ?? null),
    bathrooms: fact(overrides.bathrooms ?? null),
    squareFootage: fact(overrides.squareFootage ?? null),
    lotSizeSqft: fact(overrides.lotSizeSqft ?? null),
    yearBuilt: fact(overrides.yearBuilt ?? null),
    price: fact(200000),
    listingStatus: fact("active"),
    condition: overrides.condition !== undefined ? fact(overrides.condition) : undefined,
    lastUpdatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function buildComp(overrides: Partial<ComparableSale> = {}): ComparableSale {
  return {
    id: "test-comp",
    subjectPropertyId: "test-subject",
    origin: "mock_estimate",
    address: {
      line1: "2 Test St",
      city: "Testville",
      state: "MI",
      zip: "00000",
      formatted: "2 Test St, Testville, MI 00000",
    },
    salePrice: 200000,
    saleDate: "2026-07-28",
    pricePerSquareFoot: null,
    distanceMiles: 0,
    propertyType: "single_family",
    bedrooms: null,
    bathrooms: null,
    squareFootage: null,
    lotSizeSqft: null,
    yearBuilt: null,
    condition: null,
    renovated: null,
    units: null,
    neighborhoodSimilarity: "unknown",
    selectionReasons: [],
    ...overrides,
  };
}

describe("factor weight configuration", () => {
  it("FACTOR_WEIGHTS sums to exactly 1.0", () => {
    const total = Object.values(COMPARABLE_SALES_FACTOR_WEIGHTS).reduce((sum, w) => sum + w, 0);
    expect(total).toBeCloseTo(1.0, 10);
  });
});

describe("zero-comparable behavior", () => {
  it("returns insufficient_data with no estimate, no range, no confidence, and no comps", () => {
    const subject = buildSubject();
    const result = evaluateComparableSales(subject, [], { asOfDate: ASOF });

    expect(result.status).toBe("insufficient_data");
    expect(result.comps).toEqual([]);
    expect(result.estimatedFairValue).toBeNull();
    expect(result.likelyValueRange).toBeNull();
    expect(result.confidence).toBeNull();
    expect(result.subjectPropertyId).toBe(subject.id);
  });
});

describe("one-comparable behavior", () => {
  it("always reports low_confidence, never presents the value as reliable, but still produces a defensible estimate", () => {
    const subject = buildSubject({ squareFootage: 1000 });
    const comp = buildComp({ id: "only-comp", pricePerSquareFoot: 150, salePrice: 150000 });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF });

    expect(result.status).toBe("low_confidence");
    expect(result.comps).toHaveLength(1);
    expect(result.confidence).not.toBeNull();
    expect(result.confidence!).toBeLessThanOrEqual(0.4); // SINGLE_COMP_MAX_CONFIDENCE — a single comp is capped, however similar
    expect(result.estimatedFairValue).toBe(150000); // 150 * 1000 sqft
    expect(result.likelyValueRange).not.toBeNull();
    expect(result.likelyValueRange!.low).toBeLessThan(result.estimatedFairValue!);
    expect(result.likelyValueRange!.high).toBeGreaterThan(result.estimatedFairValue!);
  });
});

describe("multiple-comparable confidence behavior", () => {
  it("reports confident when selected comps are strongly similar on average", () => {
    const subject = buildSubject({
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
    });
    const strongCompA = buildComp({
      id: "strong-a",
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
      distanceMiles: 0.1,
      saleDate: "2026-07-20",
      pricePerSquareFoot: 100,
    });
    const strongCompB = buildComp({
      id: "strong-b",
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1480,
      distanceMiles: 0.2,
      saleDate: "2026-07-15",
      pricePerSquareFoot: 105,
    });

    const result = evaluateComparableSales(subject, [strongCompA, strongCompB], { asOfDate: ASOF });

    expect(result.status).toBe("confident");
    expect(result.confidence!).toBeGreaterThanOrEqual(0.55);
    expect(result.comps.every((c) => c.strength === "strong")).toBe(true);
  });

  it("reports low_confidence when selected comps are weak/dissimilar on average and explains the weakness per comp", () => {
    const subject = buildSubject({
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
    });
    const weakCompA = buildComp({
      id: "weak-a",
      propertyType: "condo", // different type
      bedrooms: 1,
      bathrooms: 1,
      squareFootage: 700, // far off
      distanceMiles: 1.9, // far
      saleDate: "2025-10-01", // stale
      pricePerSquareFoot: 90,
    });
    const weakCompB = buildComp({
      id: "weak-b",
      propertyType: "townhouse", // different type
      bedrooms: 1,
      bathrooms: 1,
      squareFootage: 650,
      distanceMiles: 1.8,
      saleDate: "2025-09-15",
      pricePerSquareFoot: 95,
    });

    const result = evaluateComparableSales(subject, [weakCompA, weakCompB], { asOfDate: ASOF });

    expect(result.status).toBe("low_confidence");
    expect(result.confidence!).toBeLessThan(0.55);
    for (const scored of result.comps) {
      expect(scored.strength).not.toBe("strong");
      expect(scored.differences.length).toBeGreaterThan(0); // weakness is explained
    }
  });
});

describe("property-type matching", () => {
  it("scores an exact type match as a similarity and a mismatch as a difference", () => {
    const subject = buildSubject({ propertyType: "single_family" });
    const matching = buildComp({ id: "match", propertyType: "single_family" });
    const mismatched = buildComp({ id: "mismatch", propertyType: "condo" });

    const matchResult = evaluateComparableSales(subject, [matching], { asOfDate: ASOF });
    const mismatchResult = evaluateComparableSales(subject, [mismatched], { asOfDate: ASOF });

    expect(matchResult.comps[0].similarities.some((s) => s.includes("Same property type"))).toBe(true);
    expect(mismatchResult.comps[0].differences.some((d) => d.includes("Different property type"))).toBe(true);
  });

  it("treats propertyType as unavailable when the subject's own type is not_available, rather than penalizing it", () => {
    const subject = buildSubject({ propertyType: null });
    const comp = buildComp({ id: "comp-a", propertyType: "single_family" });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF });

    expect(result.comps[0].factorsUnavailable).toContain("propertyType");
    expect(result.comps[0].factorsConsidered).not.toContain("propertyType");
  });
});

describe("distance effects", () => {
  it("scores closer comps higher than farther ones, holding every other factor equal", () => {
    // Only propertyType, distance, and recency are available here (everything
    // else on the subject is null), which makes the effect of distance alone
    // exactly computable: similarityScore = (0.30 + 0.15 * distanceScore) / 0.45.
    const subject = buildSubject({ propertyType: "single_family" });
    const near = buildComp({ id: "near", distanceMiles: 0, saleDate: "2026-07-28" });
    const mid = buildComp({ id: "mid", distanceMiles: 1, saleDate: "2026-07-28" });
    const far = buildComp({ id: "far", distanceMiles: 2, saleDate: "2026-07-28" });
    const beyondMax = buildComp({ id: "beyond", distanceMiles: 5, saleDate: "2026-07-28" });

    const nearScore = evaluateComparableSales(subject, [near], { asOfDate: ASOF }).comps[0].similarityScore;
    const midScore = evaluateComparableSales(subject, [mid], { asOfDate: ASOF }).comps[0].similarityScore;
    const farScore = evaluateComparableSales(subject, [far], { asOfDate: ASOF }).comps[0].similarityScore;
    const beyondScore = evaluateComparableSales(subject, [beyondMax], { asOfDate: ASOF }).comps[0].similarityScore;

    expect(nearScore).toBeCloseTo(1.0, 5);
    expect(midScore).toBeCloseTo(0.8333, 3);
    expect(farScore).toBeCloseTo(0.6667, 3);
    expect(beyondScore).toBeCloseTo(0.6667, 3); // clamped, not negative
    expect(nearScore).toBeGreaterThan(midScore);
    expect(midScore).toBeGreaterThan(farScore);
  });
});

describe("recency effects", () => {
  it("scores more recent sales higher than stale ones, holding every other factor equal", () => {
    // Only propertyType, distance (fixed at 0 -> score 1), and recency vary.
    // similarityScore = (0.35 + 0.10 * recencyScore) / 0.45.
    const subject = buildSubject({ propertyType: "single_family" });
    const fresh = buildComp({ id: "fresh", distanceMiles: 0, saleDate: "2026-07-28" }); // 0 days old
    const halfLife = buildComp({ id: "half", distanceMiles: 0, saleDate: "2026-04-29" }); // 90 days old
    const stale = buildComp({ id: "stale", distanceMiles: 0, saleDate: "2026-01-29" }); // 180 days old
    const veryStale = buildComp({ id: "very-stale", distanceMiles: 0, saleDate: "2025-01-01" }); // >180 days

    const freshScore = evaluateComparableSales(subject, [fresh], { asOfDate: ASOF }).comps[0].similarityScore;
    const halfScore = evaluateComparableSales(subject, [halfLife], { asOfDate: ASOF }).comps[0].similarityScore;
    const staleScore = evaluateComparableSales(subject, [stale], { asOfDate: ASOF }).comps[0].similarityScore;
    const veryStaleScore = evaluateComparableSales(subject, [veryStale], { asOfDate: ASOF }).comps[0].similarityScore;

    expect(freshScore).toBeCloseTo(1.0, 5);
    expect(staleScore).toBeCloseTo(0.7778, 3);
    expect(veryStaleScore).toBeCloseTo(0.7778, 3); // clamped
    expect(freshScore).toBeGreaterThan(halfScore);
    expect(halfScore).toBeGreaterThan(staleScore);
  });
});

describe("bedroom / bathroom / square-footage similarity", () => {
  it("bedrooms: closer counts score higher, and differences beyond the cap all bottom out equally", () => {
    const subject = buildSubject({ propertyType: "single_family", bedrooms: 3 });
    const same = buildComp({ id: "same-beds", bedrooms: 3, distanceMiles: 0, saleDate: "2026-07-28" });
    const offByOne = buildComp({ id: "off-1", bedrooms: 4, distanceMiles: 0, saleDate: "2026-07-28" });
    const offByThree = buildComp({ id: "off-3", bedrooms: 6, distanceMiles: 0, saleDate: "2026-07-28" });
    const offByFive = buildComp({ id: "off-5", bedrooms: 8, distanceMiles: 0, saleDate: "2026-07-28" });

    const sameResult = evaluateComparableSales(subject, [same], { asOfDate: ASOF }).comps[0];
    const offByOneResult = evaluateComparableSales(subject, [offByOne], { asOfDate: ASOF }).comps[0];
    const offByThreeResult = evaluateComparableSales(subject, [offByThree], { asOfDate: ASOF }).comps[0];
    const offByFiveResult = evaluateComparableSales(subject, [offByFive], { asOfDate: ASOF }).comps[0];

    expect(sameResult.similarities.some((s) => s.includes("Same bedroom count"))).toBe(true);
    expect(sameResult.similarityScore).toBeGreaterThan(offByOneResult.similarityScore);
    expect(offByOneResult.similarityScore).toBeGreaterThan(offByThreeResult.similarityScore);
    expect(offByThreeResult.similarityScore).toBeCloseTo(offByFiveResult.similarityScore, 5); // both clamped to 0
  });

  it("bathrooms: closer counts score higher (fractional differences supported)", () => {
    const subject = buildSubject({ propertyType: "single_family", bathrooms: 1.5 });
    const same = buildComp({ id: "same-baths", bathrooms: 1.5, distanceMiles: 0, saleDate: "2026-07-28" });
    const close = buildComp({ id: "close-baths", bathrooms: 2, distanceMiles: 0, saleDate: "2026-07-28" });
    const far = buildComp({ id: "far-baths", bathrooms: 4, distanceMiles: 0, saleDate: "2026-07-28" });

    const sameScore = evaluateComparableSales(subject, [same], { asOfDate: ASOF }).comps[0].similarityScore;
    const closeScore = evaluateComparableSales(subject, [close], { asOfDate: ASOF }).comps[0].similarityScore;
    const farScore = evaluateComparableSales(subject, [far], { asOfDate: ASOF }).comps[0].similarityScore;

    expect(sameScore).toBeGreaterThan(closeScore);
    expect(closeScore).toBeGreaterThan(farScore);
  });

  it("squareFootage: percentage-difference based, closer sizes score higher", () => {
    const subject = buildSubject({ propertyType: "single_family", squareFootage: 1000 });
    const identical = buildComp({ id: "sqft-identical", squareFootage: 1000, distanceMiles: 0, saleDate: "2026-07-28" });
    const fifteenPercentOff = buildComp({ id: "sqft-15", squareFootage: 1150, distanceMiles: 0, saleDate: "2026-07-28" });
    const thirtyPercentOff = buildComp({ id: "sqft-30", squareFootage: 1300, distanceMiles: 0, saleDate: "2026-07-28" });

    const identicalScore = evaluateComparableSales(subject, [identical], { asOfDate: ASOF }).comps[0].similarityScore;
    const fifteenScore = evaluateComparableSales(subject, [fifteenPercentOff], { asOfDate: ASOF }).comps[0].similarityScore;
    const thirtyScore = evaluateComparableSales(subject, [thirtyPercentOff], { asOfDate: ASOF }).comps[0].similarityScore;

    expect(identicalScore).toBeCloseTo(1.0, 3);
    expect(fifteenScore).toBeCloseTo(0.875, 3);
    expect(thirtyScore).toBeCloseTo(0.75, 3);
  });
});

describe("missing optional comparison values", () => {
  it("ignores an unavailable factor entirely instead of scoring it as 0 or penalizing the comp", () => {
    const subjectWithBedrooms = buildSubject({ propertyType: "single_family", bedrooms: 3 });
    const subjectWithoutBedrooms = buildSubject({ propertyType: "single_family", bedrooms: null });
    const comp = buildComp({ id: "comp", distanceMiles: 0, saleDate: "2026-07-28", bedrooms: null });

    const withBedroomsResult = evaluateComparableSales(subjectWithBedrooms, [comp], { asOfDate: ASOF }).comps[0];
    const withoutBedroomsResult = evaluateComparableSales(subjectWithoutBedrooms, [comp], { asOfDate: ASOF }).comps[0];

    // Same comp (bedrooms: null) evaluated against a subject that has bedrooms
    // vs. one that doesn't -> the factor is unavailable either way, so the
    // similarity score must be identical, not lower for the "has bedrooms"
    // subject as if the comp's missing bedroom count were a bad match.
    expect(withBedroomsResult.similarityScore).toBeCloseTo(withoutBedroomsResult.similarityScore, 10);
    expect(withBedroomsResult.factorsUnavailable).toContain("bedrooms");
    expect(withBedroomsResult.factorsConsidered).not.toContain("bedrooms");
    // Coverage is identical too, for the same reason.
    expect(withBedroomsResult.evidenceCoverage).toBeCloseTo(withoutBedroomsResult.evidenceCoverage, 10);
  });

  it("lot size and year built are each skipped independently when only one side has data", () => {
    const subject = buildSubject({ propertyType: "single_family", lotSizeSqft: 5000, yearBuilt: null });
    const comp = buildComp({ id: "comp", lotSizeSqft: null, yearBuilt: 1990, distanceMiles: 0, saleDate: "2026-07-28" });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF }).comps[0];

    expect(result.factorsUnavailable).toContain("lotSize"); // comp has no lot size
    expect(result.factorsUnavailable).toContain("yearBuilt"); // subject has no year built
  });

  it("evaluates the condition factor when both sides honestly report it", () => {
    const subject = buildSubject({ propertyType: "single_family", condition: "good" });
    const sameCondition = buildComp({ id: "same-cond", condition: "good", distanceMiles: 0, saleDate: "2026-07-28" });
    const differentCondition = buildComp({ id: "diff-cond", condition: "poor", distanceMiles: 0, saleDate: "2026-07-28" });

    const sameResult = evaluateComparableSales(subject, [sameCondition], { asOfDate: ASOF }).comps[0];
    const differentResult = evaluateComparableSales(subject, [differentCondition], { asOfDate: ASOF }).comps[0];

    expect(sameResult.factorsConsidered).toContain("condition");
    expect(sameResult.similarityScore).toBeGreaterThan(differentResult.similarityScore);
  });

  it("skips the condition factor when the subject has no condition fact at all", () => {
    const subject = buildSubject({ propertyType: "single_family" }); // condition left undefined
    const comp = buildComp({ id: "comp", condition: "good", distanceMiles: 0, saleDate: "2026-07-28" });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF }).comps[0];

    expect(result.factorsUnavailable).toContain("condition");
  });
});

describe("fair-value calculation", () => {
  it("weights each comp's per-square-foot estimate by its own similarityScore", () => {
    const subject = buildSubject({
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1000,
    });
    // Identical factor profiles (same distance/date/beds/baths/sqft) so both
    // comps get exactly the same similarityScore -> the fair value should be
    // a simple average of the two per-square-foot estimates.
    const compA = buildComp({
      id: "identical-profile-a",
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1000,
      distanceMiles: 0.2,
      saleDate: "2026-07-01",
      pricePerSquareFoot: 100,
    });
    const compB = buildComp({
      id: "identical-profile-b",
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1000,
      distanceMiles: 0.2,
      saleDate: "2026-07-01",
      pricePerSquareFoot: 200,
    });

    const result = evaluateComparableSales(subject, [compA, compB], { asOfDate: ASOF });

    // estimateA = 100 * 1000 = 100,000; estimateB = 200 * 1000 = 200,000;
    // equal similarity weights -> average = 150,000.
    expect(result.estimatedFairValue).toBe(150000);
  });

  it("produces no valuation at all when the subject's square footage is unknown — comps are still shown", () => {
    const subject = buildSubject({ propertyType: "triplex", squareFootage: null });
    const comp = buildComp({
      id: "no-sqft-subject",
      propertyType: "triplex",
      salePrice: 118000,
      pricePerSquareFoot: 90,
      distanceMiles: 0.1,
      saleDate: "2026-07-01",
    });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF });

    // No fabricated dollar figure of any kind — not the comp's raw sale
    // price, not a per-sqft estimate.
    expect(result.estimatedFairValue).toBeNull();
    expect(result.likelyValueRange).toBeNull();
    expect(result.rangeMethodology).toBeNull();
    expect(result.confidence).toBeNull();
    expect(result.evidenceCoverage).toBeNull();
    expect(result.status).toBe("insufficient_data");

    // But the comp is still selected and its similarity reasoning is intact.
    expect(result.comps).toHaveLength(1);
    expect(result.comps[0].comp.id).toBe("no-sqft-subject");
    expect(result.comps[0].similarities.length + result.comps[0].differences.length).toBeGreaterThan(0);
  });

  it("excludes an individual selected comp from the valuation when only that comp lacks pricePerSquareFoot, without fabricating a price for it", () => {
    const subject = buildSubject({ propertyType: "single_family", squareFootage: 1000 });
    const noPriceComp = buildComp({
      id: "no-price-per-sqft",
      salePrice: 999999, // deliberately implausible, to prove it's never used
      pricePerSquareFoot: null,
      distanceMiles: 0,
      saleDate: "2026-07-28",
    });
    const validComp = buildComp({
      id: "valid-comp",
      pricePerSquareFoot: 120,
      distanceMiles: 0,
      saleDate: "2026-07-28",
    });

    const result = evaluateComparableSales(subject, [noPriceComp, validComp], { asOfDate: ASOF });

    expect(result.comps.map((c) => c.comp.id).sort()).toEqual(["no-price-per-sqft", "valid-comp"]);
    expect(result.estimatedFairValue).toBe(120000); // only the valid comp's 120 * 1000 sqft estimate
    expect(result.status).not.toBe("insufficient_data");
  });

  it("is insufficient_data when the subject has square footage but no selected comp has a usable price/sqft", () => {
    const subject = buildSubject({ propertyType: "single_family", squareFootage: 1000 });
    const comp = buildComp({ id: "no-price", pricePerSquareFoot: null, distanceMiles: 0, saleDate: "2026-07-28" });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF });

    expect(result.estimatedFairValue).toBeNull();
    expect(result.status).toBe("insufficient_data");
    expect(result.comps).toHaveLength(1); // still shown
  });
});

describe("range methodology labeling", () => {
  it("labels every computed range as the v1 heuristic, not a statistical confidence interval", () => {
    const subject = buildSubject({ propertyType: "single_family", squareFootage: 1000 });
    const comp = buildComp({ id: "comp", pricePerSquareFoot: 100, distanceMiles: 0, saleDate: "2026-07-28" });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF });

    expect(result.rangeMethodology).toBe("v1_heuristic_range");
  });

  it("has no range methodology when there is no valuation", () => {
    const subject = buildSubject({ propertyType: "single_family", squareFootage: null });
    const comp = buildComp({ id: "comp", pricePerSquareFoot: 100, distanceMiles: 0, saleDate: "2026-07-28" });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF });

    expect(result.rangeMethodology).toBeNull();
  });
});

describe("evidence coverage and combined confidence (Batch 3A correction)", () => {
  it("a comp matching perfectly on only one or two fields does not produce high confidence", () => {
    // Subject reports almost nothing beyond propertyType, so only
    // propertyType + distance + recency (weight 0.45 of 1.0) can ever be
    // available for any comp -> evidenceCoverage is capped around 0.45,
    // well below MINIMUM_EVIDENCE_COVERAGE_FOR_CONFIDENT (0.5).
    // squareFootage is set (satisfies the valuation gate) but the comps
    // below don't report their own squareFootage, so the sqft SIMILARITY
    // factor itself still stays unavailable — this isolates the coverage
    // effect from Issue 2's separate "no subject sqft -> no valuation" gate.
    const sparseSubject = buildSubject({ propertyType: "single_family", squareFootage: 1000 });
    const perfectButSparseCompA = buildComp({
      id: "sparse-a",
      propertyType: "single_family",
      distanceMiles: 0,
      saleDate: "2026-07-28",
      pricePerSquareFoot: 100,
    });
    const perfectButSparseCompB = buildComp({
      id: "sparse-b",
      propertyType: "single_family",
      distanceMiles: 0,
      saleDate: "2026-07-28",
      pricePerSquareFoot: 100,
    });

    const result = evaluateComparableSales(sparseSubject, [perfectButSparseCompA, perfectButSparseCompB], {
      asOfDate: ASOF,
    });

    // Every available factor matched perfectly (similarityScore ~1.0), but
    // coverage is too low to call this "confident."
    expect(result.comps[0].similarityScore).toBeGreaterThan(0.95);
    expect(result.evidenceCoverage!).toBeLessThan(
      COMPARABLE_SALES_CONFIDENCE_THRESHOLDS.minimumEvidenceCoverageForConfident,
    );
    expect(result.status).toBe("low_confidence");
  });

  it("a comp with slightly lower similarity but much better data coverage produces stronger confidence", () => {
    // Two comps each, so the single-comp confidence cap (SINGLE_COMP_MAX_CONFIDENCE)
    // doesn't mask the coverage effect this test is isolating.
    //
    // Set A: near-perfect similarity, but only on a couple of factors.
    // squareFootage is set on the subject (satisfies the valuation gate) but
    // the comps below don't report their own squareFootage, so the sqft
    // SIMILARITY factor itself still stays unavailable — this isolates the
    // coverage effect from Issue 2's separate "no subject sqft" gate.
    const sparseSubject = buildSubject({ propertyType: "single_family", squareFootage: 1000 });
    const highSimLowCovA = buildComp({
      id: "high-sim-low-cov-a",
      propertyType: "single_family",
      distanceMiles: 0,
      saleDate: "2026-07-28",
      pricePerSquareFoot: 100,
    });
    const highSimLowCovB = buildComp({
      id: "high-sim-low-cov-b",
      propertyType: "single_family",
      distanceMiles: 0,
      saleDate: "2026-07-28",
      pricePerSquareFoot: 100,
    });

    // Set B: every factor available and matched well, but not perfectly.
    const richSubject = buildSubject({
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
      lotSizeSqft: 5000,
      yearBuilt: 1970,
      condition: "good",
    });
    const goodSimHighCovA = buildComp({
      id: "good-sim-high-cov-a",
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1550, // small difference
      lotSizeSqft: 5200,
      yearBuilt: 1975,
      condition: "good",
      distanceMiles: 0.2,
      saleDate: "2026-07-15",
      pricePerSquareFoot: 100,
    });
    const goodSimHighCovB = buildComp({
      id: "good-sim-high-cov-b",
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1450,
      lotSizeSqft: 4800,
      yearBuilt: 1965,
      condition: "good",
      distanceMiles: 0.3,
      saleDate: "2026-07-10",
      pricePerSquareFoot: 100,
    });

    const sparseResult = evaluateComparableSales(sparseSubject, [highSimLowCovA, highSimLowCovB], {
      asOfDate: ASOF,
    });
    const richResult = evaluateComparableSales(richSubject, [goodSimHighCovA, goodSimHighCovB], {
      asOfDate: ASOF,
    });

    // The sparse set has higher (or equal) raw similarity...
    expect(sparseResult.comps[0].similarityScore).toBeGreaterThanOrEqual(richResult.comps[0].similarityScore - 0.01);
    // ...but much lower coverage...
    expect(sparseResult.evidenceCoverage!).toBeLessThan(richResult.evidenceCoverage!);
    // ...so the well-covered set ends up with the stronger confidence.
    expect(richResult.confidence!).toBeGreaterThan(sparseResult.confidence!);
  });

  it("missing optional fields still do not count as negative matches even with coverage now tracked", () => {
    const subjectFullData = buildSubject({
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
    });
    const compMissingOptional = buildComp({
      id: "missing-optional",
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
      lotSizeSqft: null, // missing, not a bad value
      yearBuilt: null, // missing, not a bad value
      distanceMiles: 0,
      saleDate: "2026-07-28",
    });

    const result = evaluateComparableSales(subjectFullData, [compMissingOptional], { asOfDate: ASOF }).comps[0];

    // Every factor that WAS available matched perfectly.
    expect(result.similarities.length).toBeGreaterThan(0);
    expect(result.differences).toEqual([]);
    // Coverage reflects only what was actually compared (missing lotSize +
    // yearBuilt + condition = 0.05 + 0.05 + 0.10 = 0.20 of total weight).
    expect(result.evidenceCoverage).toBeCloseTo(0.8, 5);
  });

  it("input ordering is irrelevant to evidenceCoverage and confidence, same as similarityScore", () => {
    const subject = buildSubject({ propertyType: "single_family", bedrooms: 3, squareFootage: 1500 });
    const compA = buildComp({
      id: "order-a",
      propertyType: "single_family",
      bedrooms: 3,
      squareFootage: 1500,
      distanceMiles: 0.1,
      saleDate: "2026-07-20",
      pricePerSquareFoot: 100,
    });
    const compB = buildComp({
      id: "order-b",
      propertyType: "single_family",
      bedrooms: 4,
      squareFootage: 1300,
      distanceMiles: 0.8,
      saleDate: "2026-04-01",
      pricePerSquareFoot: 90,
    });

    const forward = evaluateComparableSales(subject, [compA, compB], { asOfDate: ASOF });
    const reversed = evaluateComparableSales(subject, [compB, compA], { asOfDate: ASOF });

    expect(forward.evidenceCoverage).toBeCloseTo(reversed.evidenceCoverage!, 10);
    expect(forward.confidence).toBeCloseTo(reversed.confidence!, 10);
    expect(forward.status).toBe(reversed.status);
  });
});

describe("likely-value range", () => {
  it("brackets the estimate symmetrically and is wider under low_confidence than confident", () => {
    const subject = buildSubject({
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
    });
    const strongComps = [
      buildComp({
        id: "strong-a",
        propertyType: "single_family",
        bedrooms: 3,
        bathrooms: 2,
        squareFootage: 1500,
        distanceMiles: 0.1,
        saleDate: "2026-07-20",
        pricePerSquareFoot: 100,
      }),
      buildComp({
        id: "strong-b",
        propertyType: "single_family",
        bedrooms: 3,
        bathrooms: 2,
        squareFootage: 1500,
        distanceMiles: 0.1,
        saleDate: "2026-07-20",
        pricePerSquareFoot: 100,
      }),
    ];
    const weakComps = [
      buildComp({
        id: "weak-a",
        propertyType: "condo",
        bedrooms: 1,
        distanceMiles: 1.9,
        saleDate: "2025-06-01",
        pricePerSquareFoot: 90,
      }),
      buildComp({
        id: "weak-b",
        propertyType: "townhouse",
        bedrooms: 1,
        distanceMiles: 1.8,
        saleDate: "2025-05-01",
        pricePerSquareFoot: 95,
      }),
    ];

    const confidentResult = evaluateComparableSales(subject, strongComps, { asOfDate: ASOF });
    const lowConfidenceResult = evaluateComparableSales(subject, weakComps, { asOfDate: ASOF });

    expect(confidentResult.status).toBe("confident");
    expect(lowConfidenceResult.status).toBe("low_confidence");

    const confidentSpread =
      (confidentResult.likelyValueRange!.high - confidentResult.likelyValueRange!.low) /
      confidentResult.estimatedFairValue!;
    const lowConfidenceSpread =
      (lowConfidenceResult.likelyValueRange!.high - lowConfidenceResult.likelyValueRange!.low) /
      lowConfidenceResult.estimatedFairValue!;

    expect(lowConfidenceSpread).toBeGreaterThan(confidentSpread);
    expect(confidentResult.likelyValueRange!.low).toBeLessThan(confidentResult.estimatedFairValue!);
    expect(confidentResult.likelyValueRange!.high).toBeGreaterThan(confidentResult.estimatedFairValue!);
  });
});

describe("selection reasons", () => {
  it("every selected comp carries at least one similarity or difference explaining its rank", () => {
    const subject = buildSubject({ propertyType: "single_family", bedrooms: 3, squareFootage: 1500 });
    const comp = buildComp({
      id: "explained-comp",
      propertyType: "single_family",
      bedrooms: 3,
      squareFootage: 1500,
      distanceMiles: 0.1,
      saleDate: "2026-07-20",
    });

    const result = evaluateComparableSales(subject, [comp], { asOfDate: ASOF });

    expect(result.comps[0].similarities.length + result.comps[0].differences.length).toBeGreaterThan(0);
  });
});

describe("deterministic ordering / stability regardless of input order", () => {
  it("ranks the top MAX_SELECTED_COMPS by similarity and never depends on fixture array order", () => {
    const subject = buildSubject({ propertyType: "single_family", bedrooms: 3, squareFootage: 1500 });
    const strong = buildComp({
      id: "z-strong",
      propertyType: "single_family",
      bedrooms: 3,
      squareFootage: 1500,
      distanceMiles: 0.05,
      saleDate: "2026-07-25",
    });
    const medium = buildComp({
      id: "a-medium",
      propertyType: "single_family",
      bedrooms: 4,
      squareFootage: 1700,
      distanceMiles: 0.6,
      saleDate: "2026-05-01",
    });
    const weak = buildComp({
      id: "m-weak",
      propertyType: "condo",
      bedrooms: 1,
      squareFootage: 700,
      distanceMiles: 1.9,
      saleDate: "2025-06-01",
    });

    const forward = evaluateComparableSales(subject, [strong, medium, weak], { asOfDate: ASOF });
    const reversed = evaluateComparableSales(subject, [weak, medium, strong], { asOfDate: ASOF });
    const shuffled = evaluateComparableSales(subject, [medium, weak, strong], { asOfDate: ASOF });

    const forwardIds = forward.comps.map((c) => c.comp.id);
    const reversedIds = reversed.comps.map((c) => c.comp.id);
    const shuffledIds = shuffled.comps.map((c) => c.comp.id);

    expect(forwardIds).toEqual(["z-strong", "a-medium", "m-weak"]);
    expect(reversedIds).toEqual(forwardIds);
    expect(shuffledIds).toEqual(forwardIds);
  });

  it("breaks similarity ties deterministically by comp id, not input position", () => {
    const subject = buildSubject({ propertyType: "single_family" });
    // Identical factor profiles -> identical similarityScore -> id order decides.
    const compB = buildComp({ id: "b-tie", distanceMiles: 0.5, saleDate: "2026-07-01" });
    const compA = buildComp({ id: "a-tie", distanceMiles: 0.5, saleDate: "2026-07-01" });

    const orderOne = evaluateComparableSales(subject, [compB, compA], { asOfDate: ASOF });
    const orderTwo = evaluateComparableSales(subject, [compA, compB], { asOfDate: ASOF });

    expect(orderOne.comps.map((c) => c.comp.id)).toEqual(["a-tie", "b-tie"]);
    expect(orderTwo.comps.map((c) => c.comp.id)).toEqual(["a-tie", "b-tie"]);
  });

  it("selects at most MAX_SELECTED_COMPS (3) even when more are supplied", () => {
    const subject = buildSubject({ propertyType: "single_family" });
    const comps = Array.from({ length: 5 }, (_, i) =>
      buildComp({ id: `comp-${i}`, distanceMiles: i * 0.1, saleDate: "2026-07-01" }),
    );

    const result = evaluateComparableSales(subject, comps, { asOfDate: ASOF });

    expect(result.comps).toHaveLength(3);
  });
});

describe("real mock-fixture integration", () => {
  it("prop-cedar-340 (zero comps in fixtures) is insufficient_data end-to-end", async () => {
    const adapter = new MockFixtureAdapter();
    const subject = await adapter.getById("prop-cedar-340");
    expect(subject).not.toBeNull();
    if (!subject) return;

    const comps = getMockComparableSales("prop-cedar-340");
    const result = evaluateComparableSales(subject, comps, { asOfDate: ASOF });

    expect(result.status).toBe("insufficient_data");
  });

  it("prop-magnolia-9 (one comp in fixtures) is low_confidence end-to-end", async () => {
    const adapter = new MockFixtureAdapter();
    const subject = await adapter.getById("prop-magnolia-9");
    expect(subject).not.toBeNull();
    if (!subject) return;

    const comps = getMockComparableSales("prop-magnolia-9");
    expect(comps).toHaveLength(1);

    const result = evaluateComparableSales(subject, comps, { asOfDate: ASOF });

    expect(result.status).toBe("low_confidence");
    expect(result.estimatedFairValue).not.toBeNull();
  });

  it("prop-maple-514 (two well-matched comps in fixtures) produces a ranked, valued result", async () => {
    const adapter = new MockFixtureAdapter();
    const subject = await adapter.getById("prop-maple-514");
    expect(subject).not.toBeNull();
    if (!subject) return;

    const comps = getMockComparableSales("prop-maple-514");
    const result = evaluateComparableSales(subject, comps, { asOfDate: ASOF });

    expect(result.comps).toHaveLength(2);
    expect(result.estimatedFairValue).not.toBeNull();
    expect(result.likelyValueRange).not.toBeNull();
    // Both real comps here are close, recent, and structurally near-identical
    // to the subject, so this should not fall back to insufficient_data.
    expect(result.status).not.toBe("insufficient_data");
  });
});
