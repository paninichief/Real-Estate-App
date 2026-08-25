import { describe, it, expect } from "vitest";
import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";
import {
  PROPERTY_INVESTMENT_PROFILES,
  getMockInvestmentProfile,
} from "@/lib/investment-profile/fixtures";
import type { InvestorAnalysisValue, InvestorInputStatus } from "@/types/investment-profile";

const VALID_STATUSES: InvestorInputStatus[] = [
  "estimated",
  "mock_estimate",
  "default_assumption",
  "user_input",
  "not_available",
  "insufficient_data",
];

function allValues(profile: (typeof PROPERTY_INVESTMENT_PROFILES)[number]): InvestorAnalysisValue<unknown>[] {
  return [
    profile.expectedMonthlyRent,
    profile.vacancyRatePercent,
    profile.propertyTaxesMonthly,
    profile.insuranceMonthly,
    profile.hoaMonthly,
    profile.maintenanceReserveMonthly,
    profile.managementFeePercent,
    profile.utilitiesMonthly,
    profile.financingAssumptions.downPaymentPercent,
    profile.financingAssumptions.interestRatePercent,
    profile.financingAssumptions.loanTermYears,
  ];
}

describe("PROPERTY_INVESTMENT_PROFILES matching", () => {
  it("has exactly one profile per PROPERTY_FIXTURES id — no missing, no orphaned profiles", () => {
    const fixtureIds = new Set(PROPERTY_FIXTURES.map((f) => f.id));
    const profileIds = PROPERTY_INVESTMENT_PROFILES.map((p) => p.propertyId);

    expect(new Set(profileIds).size).toBe(profileIds.length); // no duplicate profiles
    expect(profileIds.length).toBe(fixtureIds.size);
    for (const id of fixtureIds) {
      expect(profileIds, `expected a profile for ${id}`).toContain(id);
    }
    for (const id of profileIds) {
      expect(fixtureIds.has(id), `profile ${id} does not correspond to any mock property`).toBe(true);
    }
  });

  it("getMockInvestmentProfile returns a profile whose propertyId matches the requested id", () => {
    for (const fixture of PROPERTY_FIXTURES) {
      const profile = getMockInvestmentProfile(fixture.id);
      expect(profile, `expected a profile for ${fixture.id}`).not.toBeNull();
      expect(profile?.propertyId).toBe(fixture.id);
    }
  });

  it("getMockInvestmentProfile returns null for an unknown property id", () => {
    expect(getMockInvestmentProfile("does-not-exist")).toBeNull();
  });
});

describe("PROPERTY_INVESTMENT_PROFILES value/status honesty", () => {
  it("every field uses a valid InvestorInputStatus", () => {
    for (const profile of PROPERTY_INVESTMENT_PROFILES) {
      for (const field of allValues(profile)) {
        expect(VALID_STATUSES).toContain(field.status);
      }
    }
  });

  it("not_available and insufficient_data fields never carry a fabricated value", () => {
    for (const profile of PROPERTY_INVESTMENT_PROFILES) {
      for (const field of allValues(profile)) {
        if (field.status === "not_available" || field.status === "insufficient_data") {
          expect(field.value, `${profile.propertyId} field with status ${field.status} must be null`).toBeNull();
        }
      }
    }
  });

  it("mock_estimate/estimated/default_assumption fields carry a real, finite value", () => {
    for (const profile of PROPERTY_INVESTMENT_PROFILES) {
      for (const field of allValues(profile)) {
        if (
          field.status === "mock_estimate" ||
          field.status === "estimated" ||
          field.status === "default_assumption"
        ) {
          expect(field.value, `${profile.propertyId} field with status ${field.status} must not be null`).not.toBeNull();
          expect(typeof field.value).toBe("number");
          expect(Number.isFinite(field.value as number)).toBe(true);
        }
      }
    }
  });

  it("uses every one of the four taxes/insurance status labels across the fixture set (mock_estimate, estimated, default_assumption is out of scope for these two fields, not_available)", () => {
    const taxStatuses = new Set(PROPERTY_INVESTMENT_PROFILES.map((p) => p.propertyTaxesMonthly.status));
    const insuranceStatuses = new Set(PROPERTY_INVESTMENT_PROFILES.map((p) => p.insuranceMonthly.status));

    expect(taxStatuses.has("mock_estimate")).toBe(true);
    expect(taxStatuses.has("estimated")).toBe(true);
    expect(taxStatuses.has("not_available") || taxStatuses.has("insufficient_data")).toBe(true);

    expect(insuranceStatuses.has("mock_estimate")).toBe(true);
    expect(insuranceStatuses.has("not_available") || insuranceStatuses.has("insufficient_data")).toBe(true);
  });
});

describe("Milestone 4 Part 2 Batch 1A (section B) — representative complete financial fixtures", () => {
  const completeIds = ["prop-maple-514", "prop-oak-812", "prop-poplar-77", "prop-spruce-455"];

  it("gives each of the four designated 'complete' properties a real, non-null value for every FinancialEngine-required expense field", () => {
    for (const id of completeIds) {
      const profile = getMockInvestmentProfile(id);
      expect(profile).not.toBeNull();
      if (!profile) continue;
      expect(profile.expectedMonthlyRent.value).not.toBeNull();
      expect(profile.propertyTaxesMonthly.value).not.toBeNull();
      expect(profile.insuranceMonthly.value).not.toBeNull();
      expect(profile.maintenanceReserveMonthly.value).not.toBeNull();
      expect(profile.hoaMonthly.value).not.toBeNull();
      expect(profile.utilitiesMonthly.value).not.toBeNull();
      expect(profile.managementFeePercent.value).not.toBeNull();
      expect(profile.vacancyRatePercent.value).not.toBeNull();
    }
  });

  it("records a documented 'no HOA' / 'tenant-paid utilities' zero as an explicit default_assumption, never a bare/unlabeled zero", () => {
    for (const id of completeIds) {
      const profile = getMockInvestmentProfile(id);
      expect(profile).not.toBeNull();
      if (!profile) continue;
      expect(profile.hoaMonthly.status).toBe("default_assumption");
      expect(profile.hoaMonthly.note).toBeTruthy();
      // Not every one of the four had a $0 utilities gap to fill (oak/poplar already had real owner-paid utility estimates) — only assert the zero-assumption shape for the ones that actually use it.
      if (profile.utilitiesMonthly.value === 0) {
        expect(profile.utilitiesMonthly.status).toBe("default_assumption");
        expect(profile.utilitiesMonthly.note).toBeTruthy();
      }
    }
  });

  it("distinguishes a documented mock zero from a genuinely missing value elsewhere in the same fixture set", () => {
    // prop-birch-215's utilitiesMonthly is still genuinely unknown (untouched by this batch) —
    // contrast with prop-maple-514's explicit, documented $0 utilities assumption.
    const birch = getMockInvestmentProfile("prop-birch-215");
    const maple = getMockInvestmentProfile("prop-maple-514");
    expect(birch).not.toBeNull();
    expect(maple).not.toBeNull();
    if (!birch || !maple) return;

    expect(birch.utilitiesMonthly.status).toBe("not_available");
    expect(birch.utilitiesMonthly.value).toBeNull();

    expect(maple.utilitiesMonthly.status).toBe("default_assumption");
    expect(maple.utilitiesMonthly.value).toBe(0);
  });
});

describe("prop-cedar-340 profile (deliberately sparse property)", () => {
  const profile = getMockInvestmentProfile("prop-cedar-340");

  it("marks rent, taxes, insurance, and maintenance reserve as insufficient_data with no fabricated value", () => {
    expect(profile).not.toBeNull();
    if (!profile) return;
    expect(profile.expectedMonthlyRent).toEqual(
      expect.objectContaining({ value: null, status: "insufficient_data" }),
    );
    expect(profile.propertyTaxesMonthly).toEqual(
      expect.objectContaining({ value: null, status: "insufficient_data" }),
    );
    expect(profile.insuranceMonthly).toEqual(
      expect.objectContaining({ value: null, status: "insufficient_data" }),
    );
    expect(profile.maintenanceReserveMonthly).toEqual(
      expect.objectContaining({ value: null, status: "insufficient_data" }),
    );
  });

  it("still applies the generic, property-independent defaults (vacancy, management fee, financing)", () => {
    expect(profile).not.toBeNull();
    if (!profile) return;
    expect(profile.vacancyRatePercent.status).toBe("default_assumption");
    expect(profile.vacancyRatePercent.value).not.toBeNull();
    expect(profile.managementFeePercent.status).toBe("default_assumption");
    expect(profile.financingAssumptions.downPaymentPercent.status).toBe("default_assumption");
  });
});
