import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AssumptionSourcesList } from "@/components/property-investor-analysis/assumption-sources-list";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";

function profile(overrides: Partial<PropertyInvestmentProfile> = {}): PropertyInvestmentProfile {
  return {
    propertyId: "prop-test",
    expectedMonthlyRent: { value: 1450, status: "mock_estimate", note: "Based on mock comparable rent data" },
    vacancyRatePercent: { value: 5, status: "default_assumption" },
    propertyTaxesMonthly: { value: 180, status: "mock_estimate" },
    insuranceMonthly: { value: 90, status: "mock_estimate" },
    hoaMonthly: { value: 0, status: "default_assumption" },
    maintenanceReserveMonthly: { value: 150, status: "default_assumption" },
    managementFeePercent: { value: 8, status: "default_assumption" },
    utilitiesMonthly: { value: 0, status: "default_assumption" },
    financingAssumptions: {
      downPaymentPercent: { value: 20, status: "default_assumption" },
      interestRatePercent: { value: 6.75, status: "default_assumption" },
      loanTermYears: { value: 30, status: "default_assumption" },
    },
    ...overrides,
  };
}

describe("AssumptionSourcesList", () => {
  it("renders all 11 investor-analysis assumption fields with their real provenance labels", () => {
    render(<AssumptionSourcesList profile={profile()} />);

    for (const label of [
      "Expected monthly rent",
      "Vacancy rate",
      "Property taxes (monthly)",
      "Insurance (monthly)",
      "HOA (monthly)",
      "Maintenance reserve (monthly)",
      "Management fee",
      "Utilities (monthly)",
      "Down payment",
      "Interest rate",
      "Loan term",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    expect(screen.getAllByText("Mock estimate")).toHaveLength(3); // expectedMonthlyRent, propertyTaxesMonthly, insuranceMonthly
  });

  it("shows the exact provenance status for each field, not a generic placeholder", () => {
    render(<AssumptionSourcesList profile={profile()} />);
    // expectedMonthlyRent is mock_estimate — its row must show that exact label.
    const rentRow = screen.getByText("Expected monthly rent").closest("li")!;
    expect(rentRow).toHaveTextContent("Mock estimate");
    // vacancyRatePercent is default_assumption — a distinct label.
    const vacancyRow = screen.getByText("Vacancy rate").closest("li")!;
    expect(vacancyRow).toHaveTextContent("Default assumption");
  });

  it("shows an optional note when present", () => {
    render(<AssumptionSourcesList profile={profile()} />);
    expect(screen.getByText("Based on mock comparable rent data")).toBeInTheDocument();
  });

  it("shows provenance for a value that's unavailable, never silently omitting the row", () => {
    render(
      <AssumptionSourcesList
        profile={profile({ utilitiesMonthly: { value: null, status: "not_available" } })}
      />,
    );
    const utilitiesRow = screen.getByText("Utilities (monthly)").closest("li")!;
    expect(utilitiesRow).toHaveTextContent("Not available");
  });
});
