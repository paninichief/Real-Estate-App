import { describe, it, expect } from "vitest";
import { toFinancialEngineInputs } from "@/lib/investor-analysis/to-financial-engine-inputs";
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

describe("toFinancialEngineInputs — complete profile mapping", () => {
  it("maps every field to the correct plain number", () => {
    const property = buildProperty();
    const profile = buildProfile();

    const { inputs } = toFinancialEngineInputs(property, profile);

    expect(inputs.totalAcquisitionCost).toBe(200000);
    expect(inputs.squareFootage).toBe(1500);
    expect(inputs.downPayment).toBe(40000); // 20% of 200000
    expect(inputs.interestRate).toBeCloseTo(0.0675, 10); // 6.75% -> decimal
    expect(inputs.loanTermYears).toBe(30);
    expect(inputs.monthlyRentalIncome).toBe(1500);
    expect(inputs.propertyTaxes).toBe(180);
    expect(inputs.insurance).toBe(90);
    expect(inputs.propertyManagement).toBe(120); // 8% of 1500
    expect(inputs.maintenanceReserve).toBe(150);
    expect(inputs.hoa).toBeNull();
    expect(inputs.vacancyReserve).toBe(75); // 5% of 1500
    expect(inputs.utilities).toBeNull();
  });

  it("preserves provenance separately from the plain numbers, matching each field's own status", () => {
    const property = buildProperty();
    const profile = buildProfile();

    const { provenance } = toFinancialEngineInputs(property, profile);

    expect(provenance.totalAcquisitionCost).toBe("confirmed"); // FactStatus, from the property fact
    expect(provenance.squareFootage).toBe("confirmed");
    expect(provenance.monthlyRentalIncome).toBe("mock_estimate"); // InvestorInputStatus, from the profile
    expect(provenance.propertyTaxes).toBe("mock_estimate");
    expect(provenance.hoa).toBe("not_available");
    expect(provenance.downPayment).toBe("default_assumption");
  });
});

describe("toFinancialEngineInputs — missing required inputs", () => {
  it("missing rent nulls monthlyRentalIncome AND the two rent-derived expenses, without fabricating a value", () => {
    const property = buildProperty();
    const profile = buildProfile({ expectedMonthlyRent: value<number>(null, "insufficient_data") });

    const { inputs, provenance } = toFinancialEngineInputs(property, profile);

    expect(inputs.monthlyRentalIncome).toBeNull();
    expect(inputs.propertyManagement).toBeNull();
    expect(inputs.vacancyReserve).toBeNull();
    // Provenance surfaces the rent's own status for both derived fields,
    // since the percentage itself is always a fixed default_assumption.
    expect(provenance.propertyManagement).toBe("insufficient_data");
    expect(provenance.vacancyReserve).toBe("insufficient_data");
  });

  it("missing purchase price nulls totalAcquisitionCost AND downPayment", () => {
    const property = buildProperty({ price: null });
    const profile = buildProfile();

    const { inputs } = toFinancialEngineInputs(property, profile);

    expect(inputs.totalAcquisitionCost).toBeNull();
    expect(inputs.downPayment).toBeNull();
  });

  it("missing financing inputs null exactly those fields, independent of everything else", () => {
    const property = buildProperty();
    const profile = buildProfile({
      financingAssumptions: {
        downPaymentPercent: value<number>(null, "not_available"),
        interestRatePercent: value<number>(null, "not_available"),
        loanTermYears: value<number>(null, "not_available"),
      },
    });

    const { inputs } = toFinancialEngineInputs(property, profile);

    expect(inputs.downPayment).toBeNull();
    expect(inputs.interestRate).toBeNull();
    expect(inputs.loanTermYears).toBeNull();
    // Everything else is unaffected.
    expect(inputs.totalAcquisitionCost).toBe(200000);
    expect(inputs.monthlyRentalIncome).toBe(1500);
  });

  it("missing optional expenses map to null individually, never to 0", () => {
    const property = buildProperty();
    const profile = buildProfile({
      propertyTaxesMonthly: value<number>(null, "not_available"),
      insuranceMonthly: value<number>(null, "not_available"),
      maintenanceReserveMonthly: value<number>(null, "insufficient_data"),
    });

    const { inputs } = toFinancialEngineInputs(property, profile);

    expect(inputs.propertyTaxes).toBeNull();
    expect(inputs.insurance).toBeNull();
    expect(inputs.maintenanceReserve).toBeNull();
    // hoa/utilities were already null in the base fixture; unaffected fields remain present.
    expect(inputs.monthlyRentalIncome).toBe(1500);
  });
});

describe("toFinancialEngineInputs — default assumptions and mock estimates", () => {
  it("passes through values regardless of which non-null status they carry", () => {
    const property = buildProperty();
    const profile = buildProfile({
      propertyTaxesMonthly: value(200, "estimated"),
      insuranceMonthly: value(95, "mock_estimate"),
      maintenanceReserveMonthly: value(140, "default_assumption"),
      hoaMonthly: value(50, "user_input"),
    });

    const { inputs, provenance } = toFinancialEngineInputs(property, profile);

    expect(inputs.propertyTaxes).toBe(200);
    expect(provenance.propertyTaxes).toBe("estimated");
    expect(inputs.insurance).toBe(95);
    expect(provenance.insurance).toBe("mock_estimate");
    expect(inputs.maintenanceReserve).toBe(140);
    expect(provenance.maintenanceReserve).toBe("default_assumption");
    expect(inputs.hoa).toBe(50);
    expect(provenance.hoa).toBe("user_input");
  });
});

describe("toFinancialEngineInputs — Batch 5A-3 Finding 3: derived management/vacancy provenance is a genuine worst-status combination", () => {
  it("user-input rent + default-assumption management percentage reports default_assumption, not user_input", () => {
    const property = buildProperty();
    const profile = buildProfile({
      expectedMonthlyRent: value(1500, "user_input"),
      managementFeePercent: value(8, "default_assumption"),
    });

    const { inputs, provenance } = toFinancialEngineInputs(property, profile);

    expect(inputs.propertyManagement).toBe(120); // 8% of 1500 — value unaffected by the status fix
    expect(provenance.propertyManagement).toBe("default_assumption");
  });

  it("user-input rent + default-assumption vacancy percentage reports default_assumption, not user_input", () => {
    const property = buildProperty();
    const profile = buildProfile({
      expectedMonthlyRent: value(1500, "user_input"),
      vacancyRatePercent: value(5, "default_assumption"),
    });

    const { inputs, provenance } = toFinancialEngineInputs(property, profile);

    expect(inputs.vacancyReserve).toBe(75); // 5% of 1500 — value unaffected by the status fix
    expect(provenance.vacancyReserve).toBe("default_assumption");
  });

  it("default/mock rent + user-input percentage also reports the weaker status (reverse direction)", () => {
    const property = buildProperty();
    const profile = buildProfile({
      expectedMonthlyRent: value(1500, "mock_estimate"),
      managementFeePercent: value(8, "user_input"),
      vacancyRatePercent: value(5, "user_input"),
    });

    const { inputs, provenance } = toFinancialEngineInputs(property, profile);

    expect(inputs.propertyManagement).toBe(120);
    expect(provenance.propertyManagement).toBe("mock_estimate");
    expect(inputs.vacancyReserve).toBe(75);
    expect(provenance.vacancyReserve).toBe("mock_estimate");
  });

  it("estimated mixed with user-input reports estimated (the weaker of the two)", () => {
    const property = buildProperty();
    const profile = buildProfile({
      expectedMonthlyRent: value(1500, "estimated"),
      managementFeePercent: value(8, "user_input"),
    });

    const { inputs, provenance } = toFinancialEngineInputs(property, profile);

    expect(inputs.propertyManagement).toBe(120);
    expect(provenance.propertyManagement).toBe("estimated");
  });

  it("final metric provenance reflects the corrected mixed case end-to-end", () => {
    const property = buildProperty();
    const profile = buildProfile({
      expectedMonthlyRent: value(1500, "user_input"),
      managementFeePercent: value(8, "default_assumption"),
      vacancyRatePercent: value(5, "default_assumption"),
    });

    const { provenance } = toFinancialEngineInputs(property, profile);

    // Both rent-derived expenses surface the weaker (rent-independent
    // percentage's) status, not the stronger rent status — this is what
    // ultimately feeds calculate-investor-financials.ts's provenance rollup
    // for monthlyCashFlow/capRate/cashOnCashReturn.
    expect(provenance.propertyManagement).toBe("default_assumption");
    expect(provenance.vacancyReserve).toBe("default_assumption");
    expect(provenance.monthlyRentalIncome).toBe("user_input");
  });

  it("value computation is numerically unchanged across every mixed-status case above", () => {
    const property = buildProperty();
    const cases: Array<[InvestorAnalysisValue<number>["status"], InvestorAnalysisValue<number>["status"]]> = [
      ["user_input", "default_assumption"],
      ["default_assumption", "user_input"],
      ["mock_estimate", "user_input"],
      ["estimated", "user_input"],
      ["user_input", "user_input"],
    ];

    for (const [rentStatus, pctStatus] of cases) {
      const profile = buildProfile({
        expectedMonthlyRent: value(1500, rentStatus),
        managementFeePercent: value(8, pctStatus),
        vacancyRatePercent: value(5, pctStatus),
      });

      const { inputs } = toFinancialEngineInputs(property, profile);

      expect(inputs.propertyManagement).toBe(120);
      expect(inputs.vacancyReserve).toBe(75);
    }
  });
});
