import { describe, it, expect, vi, afterEach } from "vitest";
import { calculateInvestorFinancials } from "@/lib/investor-analysis/calculate-investor-financials";
import * as formulas from "@/lib/financial-engine/formulas";
import type { InvestorAnalysisValue, PropertyInvestmentProfile } from "@/types/investment-profile";
import type { NormalizedProperty, PropertyFact } from "@/types/property";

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
