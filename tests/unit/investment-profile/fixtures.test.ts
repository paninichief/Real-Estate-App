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
