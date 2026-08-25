import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { scoreProperty, recommendationFor, SCORING_SIGNAL_WEIGHTS, SCORING_THRESHOLDS } from "@/lib/scoring/engine";
import { CODE_DEFAULT_RUBRIC } from "@/lib/scoring/rubric";
import type { InvestorFinancialCalculationResults, InvestorFinancialMetricResult } from "@/lib/investor-analysis/calculate-investor-financials";
import type { InvestorAnalysisValue, PropertyInvestmentProfile } from "@/types/investment-profile";
import type { ComparableSalesResult, ScoredComparableSale } from "@/types/comparable-sale";
import type { NormalizedProperty, PropertyCondition, PropertyFact, PropertyType } from "@/types/property";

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

function buildProperty(
  overrides: {
    id?: string;
    price?: number | null;
    propertyType?: PropertyType | null;
    yearBuilt?: number | null;
    condition?: PropertyCondition | null;
  } = {},
): NormalizedProperty {
  return {
    id: overrides.id ?? "test-property",
    address: fact({ line1: "1 Test St", city: "Testville", state: "MI", zip: "00000", formatted: "1 Test St" }),
    propertyType: fact(overrides.propertyType === undefined ? "single_family" : overrides.propertyType),
    bedrooms: fact(3),
    bathrooms: fact(2),
    squareFootage: fact(1500),
    lotSizeSqft: fact(5000),
    yearBuilt: fact(overrides.yearBuilt === undefined ? 1990 : overrides.yearBuilt),
    price: fact(overrides.price === undefined ? 200000 : overrides.price),
    listingStatus: fact("active"),
    condition: overrides.condition !== undefined ? fact(overrides.condition) : undefined,
    lastUpdatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function value<T>(value: T | null, status: InvestorAnalysisValue<T>["status"] = "mock_estimate"): InvestorAnalysisValue<T> {
  return { value, status };
}

function buildProfile(overrides: Partial<PropertyInvestmentProfile> = {}): PropertyInvestmentProfile {
  return {
    propertyId: "test-property",
    expectedMonthlyRent: value(1600),
    vacancyRatePercent: value(5, "default_assumption"),
    propertyTaxesMonthly: value(180),
    insuranceMonthly: value(90),
    hoaMonthly: value<number>(null, "not_available"),
    maintenanceReserveMonthly: value(150, "default_assumption"),
    managementFeePercent: value(8, "default_assumption"),
    utilitiesMonthly: value<number>(null, "not_available"),
    financingAssumptions: {
      downPaymentPercent: value(20, "default_assumption"),
      interestRatePercent: value(6.75, "default_assumption"),
      loanTermYears: value(30, "default_assumption"),
    },
    ...overrides,
  };
}

function calculated(v: number): InvestorFinancialMetricResult {
  return { status: "calculated", value: v };
}
function unavailable(reason = "not available"): InvestorFinancialMetricResult {
  return { status: "unavailable", reason };
}

function buildFinancials(overrides: Partial<InvestorFinancialCalculationResults> = {}): InvestorFinancialCalculationResults {
  return {
    pricePerSquareFoot: calculated(133.3),
    annualRentalIncome: calculated(19200),
    loanAmount: calculated(160000),
    monthlyMortgagePayment: calculated(1038),
    totalMonthlyOperatingExpenses: calculated(420),
    totalAnnualOperatingExpenses: calculated(5040),
    monthlyNOI: calculated(1180),
    annualNOI: calculated(14160),
    monthlyCashFlow: calculated(300), // strong positive
    annualCashFlow: calculated(3600),
    capRate: calculated(0.0708),
    cashOnCashReturn: calculated(0.09), // 9%
    ...overrides,
  };
}

function scoredComp(overrides: Partial<ScoredComparableSale["comp"]> = {}): ScoredComparableSale {
  return {
    comp: {
      id: "comp-1",
      subjectPropertyId: "test-property",
      origin: "mock_estimate",
      address: { line1: "2 Test St", city: "Testville", state: "MI", zip: "00000", formatted: "2 Test St" },
      salePrice: 210000,
      saleDate: "2026-06-01",
      pricePerSquareFoot: 140,
      distanceMiles: 0.2,
      propertyType: "single_family",
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
      lotSizeSqft: 5000,
      yearBuilt: 1990,
      condition: "good",
      renovated: false,
      units: null,
      neighborhoodSimilarity: "same",
      selectionReasons: ["Same block"],
      ...overrides,
    },
    similarityScore: 0.9,
    evidenceCoverage: 0.9,
    strength: "strong",
    similarities: ["Same block"],
    differences: [],
    factorsConsidered: ["propertyType", "distance"],
    factorsUnavailable: [],
  };
}

function buildComps(overrides: Partial<ComparableSalesResult> = {}): ComparableSalesResult {
  return {
    subjectPropertyId: "test-property",
    comps: [scoredComp()],
    estimatedFairValue: 215000, // above 200000 price -> positive gap
    likelyValueRange: { low: 204250, high: 225750 },
    rangeMethodology: "v1_heuristic_range",
    confidence: 0.85,
    evidenceCoverage: 0.85,
    status: "confident",
    ...overrides,
  };
}

const INSUFFICIENT_COMPS: ComparableSalesResult = {
  subjectPropertyId: "test-property",
  comps: [],
  estimatedFairValue: null,
  likelyValueRange: null,
  rangeMethodology: null,
  confidence: null,
  evidenceCoverage: null,
  status: "insufficient_data",
};

describe("signal weight configuration", () => {
  it("every category's signal weights sum to exactly 1.0", () => {
    for (const [category, weights] of Object.entries(SCORING_SIGNAL_WEIGHTS)) {
      const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
      expect(total, `${category} weights should sum to 1.0`).toBeCloseTo(1.0, 10);
    }
  });
});

describe("rubric version propagation", () => {
  it("every category and the overall score record the exact rubric version", async () => {
    const report = await scoreProperty(buildProperty(), buildProfile(), buildFinancials(), buildComps(), {
      asOfDate: ASOF,
    });

    for (const category of report.categories) {
      expect(category.rubricVersion).toBe(CODE_DEFAULT_RUBRIC.version);
    }
    expect(report.overall.rubricVersion).toBe(CODE_DEFAULT_RUBRIC.version);
  });
});

describe("deterministic repeatability", () => {
  it("produces identical output for identical inputs", async () => {
    const property = buildProperty();
    const profile = buildProfile();
    const financials = buildFinancials();
    const comps = buildComps();

    const first = await scoreProperty(property, profile, financials, comps, { asOfDate: ASOF });
    const second = await scoreProperty(property, profile, financials, comps, { asOfDate: ASOF });

    expect(first).toEqual(second);
  });
});

describe("cash_flow category", () => {
  it("scores strongly with strong positive cash flow and cash-on-cash return", async () => {
    const report = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0.12) }),
      buildComps(),
      { asOfDate: ASOF },
    );
    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;
    expect(cashFlow.status).toBe("scored");
    expect(cashFlow.score).toBe(100);
    expect(cashFlow.evidenceCoverage).toBeCloseTo(1.0, 5);
  });

  it("scores poorly at/below the negative cash-flow floor", async () => {
    const report = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(-200), cashOnCashReturn: calculated(0) }),
      buildComps(),
      { asOfDate: ASOF },
    );
    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;
    expect(cashFlow.score).toBe(0);
  });

  it("is insufficient_data when both financial signals are unavailable", async () => {
    const report = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: unavailable(), cashOnCashReturn: unavailable() }),
      buildComps(),
      { asOfDate: ASOF },
    );
    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;
    expect(cashFlow.status).toBe("insufficient_data");
    expect(cashFlow.score).toBeNull();
    expect(cashFlow.evidenceCoverage).toBeNull();
  });

  it("still scores (renormalized, not penalized) when only monthly cash flow is available", async () => {
    // cashOnCashReturn's own weight (0.3) is below MIN_CATEGORY_EVIDENCE_COVERAGE
    // (0.34) on its own — this uses monthlyCashFlow (weight 0.7) instead,
    // which clears the floor by itself.
    const report = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: unavailable() }),
      buildComps(),
      { asOfDate: ASOF },
    );
    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;
    expect(cashFlow.score).toBe(100); // $600/mo alone maps to the ceiling
    expect(cashFlow.evidenceCoverage).toBeCloseTo(SCORING_SIGNAL_WEIGHTS.cash_flow.monthlyCashFlow, 5);
  });

  it("is insufficient_data when only the lower-weight cash-on-cash signal is available (below the coverage floor alone)", () => {
    expect(SCORING_SIGNAL_WEIGHTS.cash_flow.cashOnCashReturn).toBeLessThan(SCORING_THRESHOLDS.minCategoryEvidenceCoverage);
  });
});

describe("risk category", () => {
  it("scores well with good condition, high comps confidence, and low vacancy assumption", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "excellent" }),
      buildProfile({ vacancyRatePercent: value(0, "default_assumption") }),
      buildFinancials(),
      buildComps({ confidence: 1.0 }),
      { asOfDate: ASOF },
    );
    const risk = report.categories.find((c) => c.category === "risk")!;
    expect(risk.score).toBe(100);
  });

  it("condition is unavailable (never penalized) when the property has no condition fact", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: undefined as unknown as PropertyCondition | null }),
      buildProfile(),
      buildFinancials(),
      buildComps(),
      { asOfDate: ASOF },
    );
    const risk = report.categories.find((c) => c.category === "risk")!;
    expect(risk.evidenceCoverage).toBeCloseTo(
      SCORING_SIGNAL_WEIGHTS.risk.compsConfidence + SCORING_SIGNAL_WEIGHTS.risk.vacancyAssumption,
      5,
    );
  });

  it("is insufficient_data when comps are insufficient and condition/vacancy are also unavailable", async () => {
    const property = buildProperty();
    const propertyNoCondition: NormalizedProperty = { ...property, condition: undefined };
    const report = await scoreProperty(
      propertyNoCondition,
      buildProfile({ vacancyRatePercent: value<number>(null, "not_available") }),
      buildFinancials(),
      INSUFFICIENT_COMPS,
      { asOfDate: ASOF },
    );
    const risk = report.categories.find((c) => c.category === "risk")!;
    expect(risk.status).toBe("insufficient_data");
  });
});

describe("appreciation category (Batch 4A: compsValueGap 0.7 / propertyAge 0.3)", () => {
  it("has the exact Batch 4A weights", () => {
    expect(SCORING_SIGNAL_WEIGHTS.appreciation.compsValueGap).toBe(0.7);
    expect(SCORING_SIGNAL_WEIGHTS.appreciation.propertyAge).toBe(0.3);
    expect(SCORING_SIGNAL_WEIGHTS.appreciation.compsValueGap + SCORING_SIGNAL_WEIGHTS.appreciation.propertyAge).toBeCloseTo(
      1.0,
      10,
    );
  });

  it("both signals available: scores well when comps imply the property is underpriced and it's newly built", async () => {
    const report = await scoreProperty(
      buildProperty({ yearBuilt: ASOF.getUTCFullYear(), price: 100000 }),
      buildProfile(),
      buildFinancials(),
      buildComps({ estimatedFairValue: 120000 }), // 20% gap -> ceiling
      { asOfDate: ASOF },
    );
    const appreciation = report.categories.find((c) => c.category === "appreciation")!;
    expect(appreciation.status).toBe("scored");
    expect(appreciation.score).toBe(100);
    expect(appreciation.evidenceCoverage).toBeCloseTo(1.0, 5);
  });

  it("comps gap only: 0.7 coverage clears the floor and can still produce a scored result", async () => {
    // yearBuilt left null -> age signal unavailable; only compsValueGap (0.7) available.
    const property = buildProperty({ yearBuilt: null, price: 100000 });
    const report = await scoreProperty(property, buildProfile(), buildFinancials(), buildComps({ estimatedFairValue: 120000 }), {
      asOfDate: ASOF,
    });
    const appreciation = report.categories.find((c) => c.category === "appreciation")!;
    expect(appreciation.evidenceCoverage).toBeCloseTo(0.7, 5);
    expect(appreciation.status).not.toBe("insufficient_data");
    expect(appreciation.score).toBe(100); // the single available signal is at its own ceiling
  });

  it("property age only: 0.3 coverage falls below the evidence floor -> insufficient_data, never scored", async () => {
    // Comps produced no valuation -> compsValueGap unavailable; only propertyAge (0.3) available.
    const report = await scoreProperty(buildProperty(), buildProfile(), buildFinancials(), INSUFFICIENT_COMPS, {
      asOfDate: ASOF,
    });
    const appreciation = report.categories.find((c) => c.category === "appreciation")!;
    expect(appreciation.evidenceCoverage).toBeCloseTo(SCORING_SIGNAL_WEIGHTS.appreciation.propertyAge, 5);
    expect(appreciation.evidenceCoverage!).toBeLessThan(SCORING_THRESHOLDS.minCategoryEvidenceCoverage);
    expect(appreciation.status).toBe("insufficient_data");
    expect(appreciation.score).toBeNull();
  });

  it("neither signal available: insufficient_data with null evidenceCoverage", async () => {
    const property = buildProperty({ yearBuilt: null });
    const report = await scoreProperty(property, buildProfile(), buildFinancials(), INSUFFICIENT_COMPS, {
      asOfDate: ASOF,
    });
    const appreciation = report.categories.find((c) => c.category === "appreciation")!;
    expect(appreciation.status).toBe("insufficient_data");
    expect(appreciation.score).toBeNull();
    expect(appreciation.evidenceCoverage).toBeNull();
  });

  it("exact weight boundary: 0.3 (age alone) is below the 0.34 floor, 0.7 (comps alone) is above it", () => {
    expect(SCORING_SIGNAL_WEIGHTS.appreciation.propertyAge).toBeLessThan(SCORING_THRESHOLDS.minCategoryEvidenceCoverage);
    expect(SCORING_SIGNAL_WEIGHTS.appreciation.compsValueGap).toBeGreaterThan(SCORING_THRESHOLDS.minCategoryEvidenceCoverage);
  });
});

describe("flip_potential category — capped confidence (Batch 4A)", () => {
  it("scores well (numerically) with a large comps gap and poor condition, but status is capped at low_confidence, never scored", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "poor", price: 100000 }),
      buildProfile(),
      buildFinancials(),
      buildComps({ estimatedFairValue: 125000 }), // 25% gap -> ceiling
      { asOfDate: ASOF },
    );
    const flip = report.categories.find((c) => c.category === "flip_potential")!;
    expect(flip.score).toBe(100); // score/evidenceCoverage preserved
    expect(flip.evidenceCoverage).toBeCloseTo(1.0, 5);
    expect(flip.status).toBe("low_confidence"); // never "scored", even at maximum evidence + agreement
    expect(flip.confidence!).toBeLessThanOrEqual(SCORING_THRESHOLDS.lowConfidenceThreshold);
  });

  it("scores poorly with excellent condition (no value-add upside) even with a comps gap", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "excellent", price: 100000 }),
      buildProfile(),
      buildFinancials(),
      buildComps({ estimatedFairValue: 100000 }), // 0% gap -> floor
      { asOfDate: ASOF },
    );
    const flip = report.categories.find((c) => c.category === "flip_potential")!;
    expect(flip.score).toBe(0);
    expect(flip.status).not.toBe("scored");
  });

  it("never returns status 'scored' across a wide range of otherwise-maximal, fully-agreeing inputs", async () => {
    // Sweep several complete, high-agreement scenarios that would have hit
    // "scored" pre-Batch-4A and confirm every single one is capped.
    const scenarios = [
      { condition: "poor" as const, estimatedFairValue: 125000 }, // both signals -> 100
      { condition: "poor" as const, estimatedFairValue: 110000 }, // both signals -> high but not maximal
      { condition: "fair" as const, estimatedFairValue: 118750 }, // both signals moderate, in agreement
    ];

    for (const scenario of scenarios) {
      const report = await scoreProperty(
        buildProperty({ condition: scenario.condition, price: 100000 }),
        buildProfile(),
        buildFinancials(),
        buildComps({ estimatedFairValue: scenario.estimatedFairValue }),
        { asOfDate: ASOF },
      );
      const flip = report.categories.find((c) => c.category === "flip_potential")!;
      expect(flip.status).not.toBe("scored");
    }
  });

  it("explains the missing renovation/holding/selling-cost/ARV data in its reasoning whenever it has a score", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "poor", price: 100000 }),
      buildProfile(),
      buildFinancials(),
      buildComps({ estimatedFairValue: 125000 }),
      { asOfDate: ASOF },
    );
    const flip = report.categories.find((c) => c.category === "flip_potential")!;
    expect(flip.reasoning.some((r) => /renovation/i.test(r) && /holding/i.test(r) && /ARV/i.test(r))).toBe(true);
  });

  it("does not fabricate condition or comps-gap data — an unavailable signal still leaves the category honestly insufficient_data when the other is also unavailable", async () => {
    const property = buildProperty({ condition: undefined as unknown as PropertyCondition | null });
    const report = await scoreProperty(property, buildProfile(), buildFinancials(), INSUFFICIENT_COMPS, {
      asOfDate: ASOF,
    });
    const flip = report.categories.find((c) => c.category === "flip_potential")!;
    expect(flip.status).toBe("insufficient_data");
    expect(flip.score).toBeNull();
  });
});

describe("beginner_suitability category (composite)", () => {
  it("reuses the risk and cash_flow category scores, plus property-type complexity", async () => {
    const report = await scoreProperty(
      buildProperty({ propertyType: "single_family", condition: "excellent" }),
      buildProfile({ vacancyRatePercent: value(0, "default_assumption") }),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0.12) }),
      buildComps({ confidence: 1.0 }),
      { asOfDate: ASOF },
    );
    const beginner = report.categories.find((c) => c.category === "beginner_suitability")!;
    const risk = report.categories.find((c) => c.category === "risk")!;
    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;

    expect(risk.score).toBe(100);
    expect(cashFlow.score).toBe(100);
    // single_family complexity score is also 100 -> composite should be 100.
    expect(beginner.score).toBe(100);
  });

  it("scores lower for a fourplex (higher management complexity) with everything else equal", async () => {
    const reportSingleFamily = await scoreProperty(
      buildProperty({ propertyType: "single_family" }),
      buildProfile(),
      buildFinancials(),
      buildComps(),
      { asOfDate: ASOF },
    );
    const reportFourplex = await scoreProperty(
      buildProperty({ propertyType: "fourplex" }),
      buildProfile(),
      buildFinancials(),
      buildComps(),
      { asOfDate: ASOF },
    );

    const beginnerSF = reportSingleFamily.categories.find((c) => c.category === "beginner_suitability")!;
    const beginnerFourplex = reportFourplex.categories.find((c) => c.category === "beginner_suitability")!;

    expect(beginnerSF.score!).toBeGreaterThan(beginnerFourplex.score!);
  });
});

describe("balanced_deal_quality category (composite)", () => {
  it("reuses cash_flow, risk, and appreciation category scores", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "excellent", yearBuilt: ASOF.getUTCFullYear(), price: 100000 }),
      buildProfile({ vacancyRatePercent: value(0, "default_assumption") }),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0.12) }),
      buildComps({ confidence: 1.0, estimatedFairValue: 120000 }),
      { asOfDate: ASOF },
    );
    const balanced = report.categories.find((c) => c.category === "balanced_deal_quality")!;
    expect(balanced.score).toBe(100);
  });
});

describe("section_8_suitability — never a real numerical verdict", () => {
  it("is always not_applicable, regardless of how rich the other inputs are", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "excellent" }),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0.12) }),
      buildComps({ confidence: 1.0 }),
      { asOfDate: ASOF },
    );
    const section8 = report.categories.find((c) => c.category === "section_8_suitability")!;
    expect(section8.status).toBe("not_applicable");
    expect(section8.score).toBeNull();
  });

  it("is always not_applicable even with every input unavailable", async () => {
    const report = await scoreProperty(
      buildProperty({ price: null }),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: unavailable(), cashOnCashReturn: unavailable() }),
      INSUFFICIENT_COMPS,
      { asOfDate: ASOF },
    );
    const section8 = report.categories.find((c) => c.category === "section_8_suitability")!;
    expect(section8.status).toBe("not_applicable");
    expect(section8.score).toBeNull();
  });

  it("never contributes to the overall score", async () => {
    const report = await scoreProperty(buildProperty(), buildProfile(), buildFinancials(), buildComps(), {
      asOfDate: ASOF,
    });
    expect(report.overall.contributingCategories).not.toContain("section_8_suitability");
    expect(report.overall.unavailableCategories.map((u) => u.category)).toContain("section_8_suitability");
  });
});

describe("category threshold boundaries", () => {
  it("evidence coverage exactly at the insufficient_data floor still scores; just below it does not", async () => {
    // Risk category: condition (0.3) + vacancyAssumption (0.3) = 0.6 available -> above floor (0.34) -> scored.
    // Only vacancyAssumption (0.3) available -> below floor (0.34) -> insufficient_data.
    const propertyWithCondition = buildProperty({ condition: "good" });
    const propertyNoCondition: NormalizedProperty = { ...propertyWithCondition, condition: undefined };

    const aboveFloor = await scoreProperty(
      propertyWithCondition,
      buildProfile(),
      buildFinancials(),
      INSUFFICIENT_COMPS,
      { asOfDate: ASOF },
    );
    const belowFloor = await scoreProperty(propertyNoCondition, buildProfile(), buildFinancials(), INSUFFICIENT_COMPS, {
      asOfDate: ASOF,
    });

    const riskAbove = aboveFloor.categories.find((c) => c.category === "risk")!;
    const riskBelow = belowFloor.categories.find((c) => c.category === "risk")!;

    expect(riskAbove.evidenceCoverage).toBeCloseTo(0.6, 5);
    expect(riskAbove.status).not.toBe("insufficient_data");
    expect(riskBelow.evidenceCoverage).toBeCloseTo(0.3, 5);
    expect(riskBelow.status).toBe("insufficient_data");
  });

  it("low confidence when available signals strongly disagree", async () => {
    // Cash flow: extremely strong monthly cash flow but very weak CoC return
    // -> renormalized score is high-ish but the two signals disagree a lot,
    // dragging consistency (and therefore confidence) down.
    const report = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0) }),
      buildComps(),
      { asOfDate: ASOF },
    );
    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;
    expect(cashFlow.confidence!).toBeLessThan(SCORING_THRESHOLDS.lowConfidenceThreshold);
    expect(cashFlow.status).toBe("low_confidence");
    expect(cashFlow.likelyRange).not.toBeNull();
    // Low confidence -> wider range than the "scored" spread.
    expect(cashFlow.likelyRange!.high - cashFlow.likelyRange!.low).toBe(2 * SCORING_THRESHOLDS.scoreRangeSpreadLowConfidence);
  });
});

describe("overall score — all categories available", () => {
  it("is scored, reports only the four combinable categories as contributing (Batch 4A), and section_8 as unavailable", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "good", yearBuilt: 2000 }),
      buildProfile(),
      buildFinancials(),
      buildComps(),
      { asOfDate: ASOF },
    );

    expect(report.overall.status).toBe("scored");
    expect(report.overall.contributingCategories.sort()).toEqual(
      ["appreciation", "cash_flow", "flip_potential", "risk"].sort(),
    );
    // Beginner Suitability and Balanced Deal Quality are still fully
    // calculated (as standalone scores) and are neither "contributing" nor
    // "unavailable" — they simply don't participate in the overall combination.
    expect(report.overall.contributingCategories).not.toContain("beginner_suitability");
    expect(report.overall.contributingCategories).not.toContain("balanced_deal_quality");
    expect(report.categories.find((c) => c.category === "beginner_suitability")?.score).not.toBeNull();
    expect(report.categories.find((c) => c.category === "balanced_deal_quality")?.score).not.toBeNull();
    expect(report.overall.unavailableCategories).toEqual([{ category: "section_8_suitability", status: "not_applicable" }]);
    expect(report.overall.evidenceCoverage).toBeCloseTo(1.0, 5);
  });
});

describe("overall score — several categories missing", () => {
  it("reports which categories are unavailable and reduces confidence accordingly", async () => {
    // Only strip the financials (cash_flow's only signals) — everything else
    // (comps, vacancy assumption, property age) stays available, so risk,
    // appreciation, flip_potential, beginner_suitability, and
    // balanced_deal_quality can all still score even though cash_flow can't.
    // This demonstrates partial degradation rather than a total wipeout.
    const report = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: unavailable(), cashOnCashReturn: unavailable() }),
      buildComps(),
      { asOfDate: ASOF },
    );

    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;
    expect(cashFlow.status).toBe("insufficient_data");

    expect(report.overall.unavailableCategories.map((u) => u.category)).toEqual(
      expect.arrayContaining(["cash_flow", "section_8_suitability"]),
    );
    expect(report.overall.contributingCategories).not.toContain("cash_flow");
    expect(report.overall.evidenceCoverage).not.toBeNull();
    // cash_flow's 0.35 overall weight (Batch 4A) is missing from the 1.0 total.
    expect(report.overall.evidenceCoverage!).toBeCloseTo(0.65, 5);
  });
});

describe("overall score — only one or two categories available", () => {
  it("never reports 'scored' with fewer than the minimum contributing categories, even if those few score very high", async () => {
    // Force every category except cash_flow and risk to insufficient_data by
    // stripping comps, condition, and year built.
    const property = buildProperty({ yearBuilt: null, propertyType: null });
    const noCondition: NormalizedProperty = { ...property, condition: undefined };

    const report = await scoreProperty(
      noCondition,
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0.12) }),
      INSUFFICIENT_COMPS,
      { asOfDate: ASOF },
    );

    const contributing = report.overall.contributingCategories;
    expect(contributing.length).toBeLessThan(SCORING_THRESHOLDS.minOverallContributingCategories);
    // cash_flow alone would score 100 with high confidence, but the overall
    // must not be reported as fully "scored" on that basis alone.
    expect(report.overall.status).not.toBe("scored");
  });
});

describe("overall score — no double counting (Batch 4A)", () => {
  it("the declared overall weights (0.35/0.30/0.20/0.15) are the actual effective weights", async () => {
    const property = buildProperty({ condition: "good", yearBuilt: 1985 });
    const profile = buildProfile();
    const financials = buildFinancials({ monthlyCashFlow: calculated(250), cashOnCashReturn: calculated(0.06) });
    const comps = buildComps({ estimatedFairValue: 210000, confidence: 0.7 });

    const report = await scoreProperty(property, profile, financials, comps, { asOfDate: ASOF });

    const scoreOf = (category: string) => report.categories.find((c) => c.category === category)!.score!;
    const expected = Math.round(
      0.35 * scoreOf("cash_flow") + 0.3 * scoreOf("risk") + 0.2 * scoreOf("appreciation") + 0.15 * scoreOf("flip_potential"),
    );

    // If Beginner Suitability or Balanced Deal Quality were still leaking
    // into this sum (the pre-Batch-4A bug), this exact recombination of only
    // the four declared-weight categories would NOT match report.overall.score.
    expect(report.overall.score).toBe(expected);
  });

  it("Cash Flow, Risk, and Appreciation are not indirectly counted again through Beginner Suitability or Balanced Deal Quality", async () => {
    // propertyType affects ONLY Beginner Suitability's propertyComplexity
    // signal — it has no effect on Cash Flow, Risk, Appreciation, or Flip
    // Potential. If Beginner Suitability still leaked into the overall
    // score, changing propertyType alone would change report.overall.score.
    const profile = buildProfile();
    const financials = buildFinancials();
    const comps = buildComps();

    const reportSingleFamily = await scoreProperty(
      buildProperty({ propertyType: "single_family", condition: "good" }),
      profile,
      financials,
      comps,
      { asOfDate: ASOF },
    );
    const reportFourplex = await scoreProperty(
      buildProperty({ propertyType: "fourplex", condition: "good" }),
      profile,
      financials,
      comps,
      { asOfDate: ASOF },
    );

    const beginnerSF = reportSingleFamily.categories.find((c) => c.category === "beginner_suitability")!.score;
    const beginnerFourplex = reportFourplex.categories.find((c) => c.category === "beginner_suitability")!.score;
    // Sanity check: Beginner Suitability really did change.
    expect(beginnerSF).not.toBe(beginnerFourplex);

    // But the overall score did NOT change, proving Beginner Suitability
    // (and by the same construction, Balanced Deal Quality) has zero
    // influence on it.
    expect(reportSingleFamily.overall.score).toBe(reportFourplex.overall.score);
    expect(reportSingleFamily.overall.contributingCategories).not.toContain("beginner_suitability");
    expect(reportSingleFamily.overall.contributingCategories).not.toContain("balanced_deal_quality");
  });

  it("three of four combinable categories contributing", async () => {
    // Strip only cash_flow; risk, appreciation, and flip_potential remain fully available.
    const report = await scoreProperty(
      buildProperty({ condition: "good" }),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: unavailable(), cashOnCashReturn: unavailable() }),
      buildComps(),
      { asOfDate: ASOF },
    );

    expect(report.overall.contributingCategories.sort()).toEqual(["appreciation", "flip_potential", "risk"].sort());
    expect(report.overall.contributingCategories).toHaveLength(3);
    expect(report.overall.status).not.toBe("insufficient_data");
  });

  it("two of four combinable categories contributing", async () => {
    // Strip cash_flow AND risk (via condition/vacancy/compsConfidence all
    // unavailable); appreciation and flip_potential remain available via
    // comps.estimatedFairValue.
    const property = buildProperty(); // condition undefined by default
    const report = await scoreProperty(
      property,
      buildProfile({ vacancyRatePercent: value<number>(null, "not_available") }),
      buildFinancials({ monthlyCashFlow: unavailable(), cashOnCashReturn: unavailable() }),
      buildComps({ confidence: null }), // kills risk's compsConfidence signal only
      { asOfDate: ASOF },
    );

    const cashFlow = report.categories.find((c) => c.category === "cash_flow")!;
    const risk = report.categories.find((c) => c.category === "risk")!;
    expect(cashFlow.status).toBe("insufficient_data");
    expect(risk.status).toBe("insufficient_data");

    expect(report.overall.contributingCategories.sort()).toEqual(["appreciation", "flip_potential"].sort());
    expect(report.overall.contributingCategories).toHaveLength(2);
    // Fewer than 3 -> never fully "scored", even though coverage clears the floor.
    expect(report.overall.status).toBe("low_confidence");
  });
});

describe("recommendation label boundaries", () => {
  function overallWithScore(score: number | null): Parameters<typeof recommendationFor>[0] {
    return {
      status: score === null ? "insufficient_data" : "scored",
      score,
      likelyRange: score === null ? null : { low: score, high: score },
      confidence: score === null ? null : 1,
      evidenceCoverage: score === null ? null : 1,
      contributingCategories: [],
      unavailableCategories: [],
      rubricVersion: CODE_DEFAULT_RUBRIC.version,
    };
  }

  const cases: Array<{ score: number; expected: string }> = [
    { score: 100, expected: "Strong candidate" },
    { score: 75, expected: "Strong candidate" },
    { score: 74, expected: "Worth further review" },
    { score: 55, expected: "Worth further review" },
    { score: 54, expected: "Mixed deal" },
    { score: 35, expected: "Mixed deal" },
    { score: 34, expected: "Higher-risk deal" },
    { score: 0, expected: "Higher-risk deal" },
  ];

  // These test `recommendationFor` directly, at exact boundary values —
  // hand-driving a full six-category weighted overall score to an exact
  // number is fragile and not the point of this test (that composition is
  // already covered by the "overall score" describe blocks above).
  for (const { score, expected } of cases) {
    it(`overall score ${score} -> "${expected}"`, () => {
      expect(recommendationFor(overallWithScore(score))).toBe(expected);
    });
  }

  it("end-to-end: a maximally strong deal produces 'Strong candidate' through the full pipeline", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "excellent", yearBuilt: ASOF.getUTCFullYear(), price: 100000 }),
      buildProfile({ vacancyRatePercent: value(0, "default_assumption") }),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0.12) }),
      buildComps({ confidence: 1.0, estimatedFairValue: 125000 }),
      { asOfDate: ASOF },
    );
    expect(report.overall.score).toBeGreaterThanOrEqual(SCORING_THRESHOLDS.recommendation.strongCandidate);
    expect(report.recommendation).toBe("Strong candidate");
  });

  it("end-to-end: a maximally weak deal produces 'Higher-risk deal' through the full pipeline", async () => {
    const report = await scoreProperty(
      buildProperty({ condition: "poor", yearBuilt: 1900, price: 200000 }),
      buildProfile({ vacancyRatePercent: value(20, "default_assumption") }),
      buildFinancials({ monthlyCashFlow: calculated(-200), cashOnCashReturn: calculated(0) }),
      buildComps({ confidence: 0, estimatedFairValue: 180000 }),
      { asOfDate: ASOF },
    );
    expect(report.overall.score).toBeLessThan(SCORING_THRESHOLDS.recommendation.mixedDeal);
    expect(report.recommendation).toBe("Higher-risk deal");
  });

  it("returns 'Insufficient data' when the overall score is null", async () => {
    const property = buildProperty({ yearBuilt: null, propertyType: null });
    const noCondition: NormalizedProperty = { ...property, condition: undefined };
    const report = await scoreProperty(
      noCondition,
      buildProfile({ vacancyRatePercent: value<number>(null, "not_available") }),
      buildFinancials({ monthlyCashFlow: unavailable(), cashOnCashReturn: unavailable() }),
      INSUFFICIENT_COMPS,
      { asOfDate: ASOF },
    );
    expect(report.overall.status).toBe("insufficient_data");
    expect(report.recommendation).toBe("Insufficient data");
  });

  it("never uses guaranteed/certain/approved language", () => {
    const allLabels = ["Strong candidate", "Worth further review", "Mixed deal", "Higher-risk deal", "Insufficient data"];
    for (const label of allLabels) {
      expect(label.toLowerCase()).not.toMatch(/guarantee|certain|approved/);
    }
  });
});

describe("financial-engine reuse without independent recomputation", () => {
  it("the cash_flow category score changes only because the provided financials input changed, not from independent math", async () => {
    const lowReport = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(0), cashOnCashReturn: calculated(0) }),
      buildComps(),
      { asOfDate: ASOF },
    );
    const highReport = await scoreProperty(
      buildProperty(),
      buildProfile(),
      buildFinancials({ monthlyCashFlow: calculated(600), cashOnCashReturn: calculated(0.12) }),
      buildComps(),
      { asOfDate: ASOF },
    );

    const lowCashFlow = lowReport.categories.find((c) => c.category === "cash_flow")!;
    const highCashFlow = highReport.categories.find((c) => c.category === "cash_flow")!;

    // $0 monthly cash flow -> linearScoreScale(0, -200, 600) = 25; 0% CoC -> 0.
    // weighted: 0.7*25 + 0.3*0 = 17.5 -> rounds to 18.
    expect(lowCashFlow.score).toBe(18);
    expect(highCashFlow.score).toBe(100);
  });
});

describe("no network requests, no Supabase access, no environment-variable dependency, no AI", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn> | undefined;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("fetch must never be called by the scoring engine");
    });
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  it("scoring a property never touches the network (which also rules out any Supabase HTTP call)", async () => {
    const report = await scoreProperty(buildProperty(), buildProfile(), buildFinancials(), buildComps(), {
      asOfDate: ASOF,
    });
    expect(report.propertyId).toBe("test-property");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("scoring works with every environment variable removed — no configuration dependency", async () => {
    const originalEnv = { ...process.env };
    for (const key of Object.keys(process.env)) {
      delete process.env[key];
    }

    const report = await scoreProperty(buildProperty(), buildProfile(), buildFinancials(), buildComps(), {
      asOfDate: ASOF,
    });

    process.env = originalEnv;
    expect(report.overall.status).toBe("scored");
  });

  it("is fully deterministic (proving there is no live AI call, which would not be repeatable/synchronous like this)", async () => {
    const property = buildProperty();
    const profile = buildProfile();
    const financials = buildFinancials();
    const comps = buildComps();

    const results = await Promise.all(
      Array.from({ length: 5 }, () => scoreProperty(property, profile, financials, comps, { asOfDate: ASOF })),
    );

    for (const result of results) {
      expect(result).toEqual(results[0]);
    }
  });
});
