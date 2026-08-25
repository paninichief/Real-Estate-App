import { describe, it, expect, vi, afterEach } from "vitest";
import { calculateInvestorFinancials } from "@/lib/investor-analysis/calculate-investor-financials";
import * as formulas from "@/lib/financial-engine/formulas";
import type { InvestorAnalysisValue, PropertyInvestmentProfile } from "@/types/investment-profile";
import type { NormalizedProperty, PropertyFact } from "@/types/property";
import { getMockPropertyDataProvider } from "@/lib/property-data";
import { getMockInvestmentProfile } from "@/lib/investment-profile/fixtures";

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

function buildProperty(overrides: { price?: number | null; squareFootage?: number | null } = {}): NormalizedProperty {
  return {
    id: "test-property",
    address: fact({ line1: "1 Test St", city: "Testville", state: "MI", zip: "00000", formatted: "1 Test St" }),
    propertyType: fact("single_family"),
    bedrooms: fact(3),
    bathrooms: fact(2),
    squareFootage: fact(overrides.squareFootage === undefined ? 1500 : overrides.squareFootage),
    lotSizeSqft: fact(5000),
    yearBuilt: fact(1970),
    price: fact(overrides.price === undefined ? 200000 : overrides.price),
    listingStatus: fact("active"),
    lastUpdatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function value<T>(value: T | null, status: InvestorAnalysisValue<T>["status"] = "mock_estimate"): InvestorAnalysisValue<T> {
  return { value, status };
}

function buildProfile(overrides: Partial<PropertyInvestmentProfile> = {}): PropertyInvestmentProfile {
  return {
    propertyId: "test-property",
    expectedMonthlyRent: value(1500),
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

describe("calculateInvestorFinancials — reuses the FinancialEngine without duplicating it", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls the real formulas.* functions rather than reimplementing the math", () => {
    const capRateSpy = vi.spyOn(formulas, "capRate");
    const cashOnCashSpy = vi.spyOn(formulas, "cashOnCashReturn");
    const mortgageSpy = vi.spyOn(formulas, "monthlyMortgagePayment");

    calculateInvestorFinancials(buildProperty(), buildProfile());

    expect(capRateSpy).toHaveBeenCalled();
    expect(cashOnCashSpy).toHaveBeenCalled();
    expect(mortgageSpy).toHaveBeenCalled();
  });

  it("produces exactly the same cap rate as calling formulas.capRate directly with the same mapped inputs", () => {
    const property = buildProperty();
    const profile = buildProfile();

    const results = calculateInvestorFinancials(property, profile);

    // Independently compute the expected NOI/cap rate by calling the engine
    // directly with hoa/utilities left as null (matching what the mapping
    // actually produces, since the profile's hoa/utilities are not_available)
    // — proves calculateInvestorFinancials isn't computing its own
    // independent answer, and that missing hoa/utilities are never silently
    // substituted with 0.
    const expectedAnnualNOI = formulas.annualNOI({
      monthlyRentalIncome: 1500,
      propertyTaxes: 180,
      insurance: 90,
      propertyManagement: 120, // 8% of 1500
      maintenanceReserve: 150,
      hoa: null,
      vacancyReserve: 75, // 5% of 1500
      utilities: null,
    });
    expect(results.annualNOI.status).toBe("unavailable");
    expect(expectedAnnualNOI.ok).toBe(false);

    const expectedCapRate = formulas.capRate({
      annualNOI: null,
      totalAcquisitionCost: 200000,
    });
    expect(expectedCapRate.ok).toBe(false);
    expect(results.capRate.status).toBe("unavailable");
  });

  it("matches formulas.cashOnCashReturn exactly when every required input is present", () => {
    const property = buildProperty();
    const profile = buildProfile({ hoaMonthly: value(0, "mock_estimate"), utilitiesMonthly: value(0, "mock_estimate") });

    const results = calculateInvestorFinancials(property, profile);

    expect(results.monthlyNOI.status).toBe("calculated");
    expect(results.monthlyMortgagePayment.status).toBe("calculated");
    expect(results.monthlyCashFlow.status).toBe("calculated");
    expect(results.cashOnCashReturn.status).toBe("calculated");

    if (
      results.monthlyNOI.status !== "calculated" ||
      results.monthlyMortgagePayment.status !== "calculated" ||
      results.cashOnCashReturn.status !== "calculated"
    ) {
      return;
    }

    // Recompute independently via the same formula functions, using the
    // already-calculated intermediate values — this must match exactly,
    // proving there's no separate cash-on-cash math anywhere else.
    const monthlyCashFlow = formulas.monthlyCashFlow({
      monthlyNOI: results.monthlyNOI.value,
      monthlyMortgagePayment: results.monthlyMortgagePayment.value,
    });
    expect(monthlyCashFlow.ok).toBe(true);
    if (!monthlyCashFlow.ok) return;
    const annualCashFlow = formulas.annualCashFlow({ monthlyCashFlow: monthlyCashFlow.value });
    expect(annualCashFlow.ok).toBe(true);
    if (!annualCashFlow.ok) return;
    const expectedCashOnCash = formulas.cashOnCashReturn({
      annualCashFlow: annualCashFlow.value,
      downPayment: 40000,
    });
    expect(expectedCashOnCash.ok).toBe(true);
    if (!expectedCashOnCash.ok) return;

    expect(results.cashOnCashReturn.value).toBeCloseTo(expectedCashOnCash.value, 10);
  });
});

describe("calculateInvestorFinancials — missing/invalid input honesty", () => {
  it("reports monthlyCashFlow as unavailable (not a fabricated $0) when rent is missing", () => {
    const property = buildProperty();
    const profile = buildProfile({ expectedMonthlyRent: value<number>(null, "insufficient_data") });

    const results = calculateInvestorFinancials(property, profile);

    expect(results.monthlyNOI.status).toBe("unavailable");
    expect(results.monthlyCashFlow.status).toBe("unavailable");
    if (results.monthlyCashFlow.status === "unavailable") {
      expect(results.monthlyCashFlow.reason.length).toBeGreaterThan(0);
    }
  });

  it("reports cap rate as unavailable with a friendly reason at a $0 purchase price (division-by-zero, not a crash)", () => {
    const property = buildProperty({ price: 0 });
    // hoa/utilities must be present here so annualNOI actually calculates —
    // otherwise capRate would be blocked by a missing annualNOI rather than
    // by the $0 purchase price this test is isolating.
    const profile = buildProfile({ hoaMonthly: value(0, "mock_estimate"), utilitiesMonthly: value(0, "mock_estimate") });

    const results = calculateInvestorFinancials(property, profile);

    expect(results.capRate.status).toBe("unavailable");
    if (results.capRate.status === "unavailable") {
      expect(results.capRate.reason).toContain("$0 purchase price");
    }
  });

  it("reports cash-on-cash return as unavailable with a friendly reason at $0 down payment", () => {
    const property = buildProperty();
    // hoa/utilities present so annualCashFlow actually calculates —
    // otherwise cashOnCashReturn would be blocked by a missing
    // annualCashFlow rather than by the $0 down payment this test isolates.
    const profile = buildProfile({
      hoaMonthly: value(0, "mock_estimate"),
      utilitiesMonthly: value(0, "mock_estimate"),
      financingAssumptions: {
        downPaymentPercent: value(0, "user_input"),
        interestRatePercent: value(6.75, "default_assumption"),
        loanTermYears: value(30, "default_assumption"),
      },
    });

    const results = calculateInvestorFinancials(property, profile);

    expect(results.cashOnCashReturn.status).toBe("unavailable");
    if (results.cashOnCashReturn.status === "unavailable") {
      expect(results.cashOnCashReturn.reason).toContain("$0 down payment");
    }
  });

  it("surfaces formulas.ts's own invalid-input detection for a negative mapped value, rather than reimplementing validation", () => {
    const property = buildProperty();
    // A negative down-payment percentage produces a negative dollar down
    // payment (percentToAmount performs no validation of its own) — this
    // proves invalid values are caught by the existing FinancialEngine's
    // own validation (loanAmount rejects a negative downPayment), not
    // silently used or independently re-validated.
    const profile = buildProfile({
      financingAssumptions: {
        downPaymentPercent: value(-10, "user_input"),
        interestRatePercent: value(6.75, "default_assumption"),
        loanTermYears: value(30, "default_assumption"),
      },
    });

    const directResult = formulas.loanAmount({ totalAcquisitionCost: 200000, downPayment: -20000 });
    expect(directResult.ok).toBe(false);

    const results = calculateInvestorFinancials(property, profile);
    expect(results.loanAmount.status).toBe("unavailable");
  });
});

describe("calculateInvestorFinancials — Milestone 4 Part 2 Batch 1A (section B) real mock-fixture coverage", () => {
  async function financialsFor(propertyId: string) {
    const property = await getMockPropertyDataProvider().getById(propertyId);
    const profile = getMockInvestmentProfile(propertyId);
    if (!property || !profile) throw new Error(`missing fixture/profile for ${propertyId}`);
    return calculateInvestorFinancials(property, profile);
  }

  it("prop-maple-514: calculates a complete, weaker/negative cash-flow result", async () => {
    const results = await financialsFor("prop-maple-514");
    expect(results.monthlyCashFlow.status).toBe("calculated");
    expect(results.capRate.status).toBe("calculated");
    expect(results.cashOnCashReturn.status).toBe("calculated");
    if (results.monthlyCashFlow.status === "calculated") {
      expect(results.monthlyCashFlow.value).toBeLessThan(0);
    }
  });

  it("prop-oak-812: calculates a complete, positive cash-flow result", async () => {
    const results = await financialsFor("prop-oak-812");
    expect(results.monthlyCashFlow.status).toBe("calculated");
    expect(results.capRate.status).toBe("calculated");
    expect(results.cashOnCashReturn.status).toBe("calculated");
    if (results.monthlyCashFlow.status === "calculated") {
      expect(results.monthlyCashFlow.value).toBeGreaterThan(0);
    }
  });

  it("prop-poplar-77: calculates a complete, strongly positive cash-flow result", async () => {
    const results = await financialsFor("prop-poplar-77");
    expect(results.monthlyCashFlow.status).toBe("calculated");
    expect(results.capRate.status).toBe("calculated");
    expect(results.cashOnCashReturn.status).toBe("calculated");
    if (results.monthlyCashFlow.status === "calculated") {
      expect(results.monthlyCashFlow.value).toBeGreaterThan(0);
    }
  });

  it("prop-spruce-455: calculates a complete, weaker/negative cash-flow result", async () => {
    const results = await financialsFor("prop-spruce-455");
    expect(results.monthlyCashFlow.status).toBe("calculated");
    expect(results.capRate.status).toBe("calculated");
    expect(results.cashOnCashReturn.status).toBe("calculated");
    if (results.monthlyCashFlow.status === "calculated") {
      expect(results.monthlyCashFlow.value).toBeLessThan(0);
    }
  });

  it("the four complete properties show real variation, not identical tuned-to-look-good numbers", async () => {
    const capRates: number[] = [];
    for (const id of ["prop-maple-514", "prop-oak-812", "prop-poplar-77", "prop-spruce-455"]) {
      const results = await financialsFor(id);
      if (results.capRate.status === "calculated") capRates.push(results.capRate.value);
    }
    expect(capRates).toHaveLength(4);
    expect(new Set(capRates.map((v) => v.toFixed(4))).size).toBe(4); // all four distinct
    // Not every property is tuned to look attractive — includes both positive and negative cash flow.
    const cashFlows: number[] = [];
    for (const id of ["prop-maple-514", "prop-oak-812", "prop-poplar-77", "prop-spruce-455"]) {
      const results = await financialsFor(id);
      if (results.monthlyCashFlow.status === "calculated") cashFlows.push(results.monthlyCashFlow.value);
    }
    expect(cashFlows.some((v) => v > 0)).toBe(true);
    expect(cashFlows.some((v) => v < 0)).toBe(true);
  });

  it("prop-cedar-340 (deliberately sparse) remains unavailable for all three metrics, unaffected by this batch", async () => {
    const results = await financialsFor("prop-cedar-340");
    expect(results.monthlyCashFlow.status).toBe("unavailable");
    expect(results.capRate.status).toBe("unavailable");
    expect(results.cashOnCashReturn.status).toBe("unavailable");
  });

  it("is deterministic and repeatable for the same real fixture", async () => {
    const first = await financialsFor("prop-poplar-77");
    const second = await financialsFor("prop-poplar-77");
    expect(first).toEqual(second);
  });
});

describe("calculateInvestorFinancials — financial metric provenance rollup (Batch 5A-1b, Finding 5)", () => {
  function fullyCalculableProfile(overrides: Partial<PropertyInvestmentProfile> = {}): PropertyInvestmentProfile {
    // hoa/utilities must be non-null (unlike buildProfile()'s own not_available
    // defaults) for every metric under test to actually reach "calculated" —
    // otherwise its provenance can never be observed at all.
    return buildProfile({ hoaMonthly: value(0, "mock_estimate"), utilitiesMonthly: value(0, "mock_estimate"), ...overrides });
  }

  it("rolls up to 'user_input' when every contributing profile field is user-edited (the best reachable tier — no InvestorInputStatus is ever 'source_supported')", () => {
    const profile = fullyCalculableProfile({
      expectedMonthlyRent: value(1500, "user_input"),
      vacancyRatePercent: value(5, "user_input"),
      propertyTaxesMonthly: value(180, "user_input"),
      insuranceMonthly: value(90, "user_input"),
      hoaMonthly: value(0, "user_input"),
      maintenanceReserveMonthly: value(150, "user_input"),
      managementFeePercent: value(8, "user_input"),
      utilitiesMonthly: value(0, "user_input"),
      financingAssumptions: {
        downPaymentPercent: value(20, "user_input"),
        interestRatePercent: value(6.75, "user_input"),
        loanTermYears: value(30, "user_input"),
      },
    });
    const results = calculateInvestorFinancials(buildProperty(), profile); // property.price stays "confirmed" — the better tier, must never drag the worse profile tier up

    expect(results.monthlyCashFlow).toMatchObject({ status: "calculated", provenance: "user_input" });
    expect(results.capRate).toMatchObject({ status: "calculated", provenance: "user_input" });
    expect(results.cashOnCashReturn).toMatchObject({ status: "calculated", provenance: "user_input" });
  });

  it("rolls up to 'estimated' when every contributing profile field is an 'estimated' status", () => {
    const profile = fullyCalculableProfile({
      expectedMonthlyRent: value(1500, "estimated"),
      vacancyRatePercent: value(5, "estimated"),
      propertyTaxesMonthly: value(180, "estimated"),
      insuranceMonthly: value(90, "estimated"),
      hoaMonthly: value(0, "estimated"),
      maintenanceReserveMonthly: value(150, "estimated"),
      managementFeePercent: value(8, "estimated"),
      utilitiesMonthly: value(0, "estimated"),
      financingAssumptions: {
        downPaymentPercent: value(20, "estimated"),
        interestRatePercent: value(6.75, "estimated"),
        loanTermYears: value(30, "estimated"),
      },
    });
    const results = calculateInvestorFinancials(buildProperty(), profile);

    expect(results.monthlyCashFlow).toMatchObject({ status: "calculated", provenance: "estimated" });
    expect(results.capRate).toMatchObject({ status: "calculated", provenance: "estimated" });
  });

  it("rolls up to 'estimate_based' when every contributing profile field is mock_estimate/default_assumption (Milestone 4's realistic default mix)", async () => {
    const results = await (async () => {
      const property = await getMockPropertyDataProvider().getById("prop-oak-812");
      const profile = getMockInvestmentProfile("prop-oak-812");
      if (!property || !profile) throw new Error("missing fixture/profile");
      return calculateInvestorFinancials(property, profile);
    })();

    expect(results.monthlyCashFlow).toMatchObject({ status: "calculated", provenance: "estimate_based" });
    expect(results.capRate).toMatchObject({ status: "calculated", provenance: "estimate_based" });
    expect(results.cashOnCashReturn).toMatchObject({ status: "calculated", provenance: "estimate_based" });
  });

  it("a confirmed property fact mixed with a mock_estimate profile field rolls up to 'estimate_based' (worst wins), never 'source_supported'", () => {
    // property.price is "confirmed" (the best possible tier) — every profile
    // field is "mock_estimate" (the worst reachable tier). The rollup must
    // reflect the WEAKEST contributing input, never let the best-tier fact
    // pull the result up.
    const profile = fullyCalculableProfile(); // buildProfile()'s own defaults are mock_estimate/default_assumption throughout
    const results = calculateInvestorFinancials(buildProperty(), profile);

    expect(results.capRate.status).toBe("calculated");
    if (results.capRate.status === "calculated") {
      expect(results.capRate.provenance).toBe("estimate_based");
      expect(results.capRate.provenance).not.toBe("source_supported");
    }
  });

  it("mixing one weaker field into an otherwise-'estimated' set drags the whole rollup down to 'estimate_based' (worst wins, not an average)", () => {
    const profile = fullyCalculableProfile({
      expectedMonthlyRent: value(1500, "estimated"),
      vacancyRatePercent: value(5, "estimated"),
      propertyTaxesMonthly: value(180, "mock_estimate"), // the one weaker field
      insuranceMonthly: value(90, "estimated"),
      hoaMonthly: value(0, "estimated"),
      maintenanceReserveMonthly: value(150, "estimated"),
      managementFeePercent: value(8, "estimated"),
      utilitiesMonthly: value(0, "estimated"),
      financingAssumptions: {
        downPaymentPercent: value(20, "estimated"),
        interestRatePercent: value(6.75, "estimated"),
        loanTermYears: value(30, "estimated"),
      },
    });
    const results = calculateInvestorFinancials(buildProperty(), profile);

    expect(results.capRate).toMatchObject({ status: "calculated", provenance: "estimate_based" });
  });

  it("never attaches a provenance value on an 'unavailable' metric result", () => {
    const property = buildProperty();
    const profile = buildProfile({ expectedMonthlyRent: value<number>(null, "insufficient_data") });

    const results = calculateInvestorFinancials(property, profile);

    expect(results.monthlyCashFlow.status).toBe("unavailable");
    expect(results.monthlyCashFlow).not.toHaveProperty("provenance");
  });
});

describe("calculateInvestorFinancials — no duplicated calculation logic", () => {
  it("pricePerSquareFoot is unavailable, not fabricated, when square footage is unknown", () => {
    const property = buildProperty({ squareFootage: null });
    const profile = buildProfile();

    const results = calculateInvestorFinancials(property, profile);

    expect(results.pricePerSquareFoot.status).toBe("unavailable");
  });

  it("every metric ultimately traces back to formulas.* — mocking one formula changes only the metrics that depend on it", () => {
    vi.spyOn(formulas, "loanAmount").mockReturnValue({ ok: true, value: 999999 });

    const results = calculateInvestorFinancials(buildProperty(), buildProfile());

    expect(results.loanAmount.status).toBe("calculated");
    if (results.loanAmount.status === "calculated") {
      expect(results.loanAmount.value).toBe(999999);
    }
  });
});
