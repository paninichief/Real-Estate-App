import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NeighborhoodMarketSection, NEIGHBORHOOD_MARKET_REASON } from "@/components/property-investor-analysis/sections/neighborhood-market-section";
import { FutureStrategiesSection, FUTURE_STRATEGIES_REASON } from "@/components/property-investor-analysis/sections/future-strategies-section";
import { EnvironmentalRiskSection, ENVIRONMENTAL_RISK_REASON } from "@/components/property-investor-analysis/sections/environmental-risk-section";
import { PropertyConditionSection, PROPERTY_CONDITION_SCOPE_NOTE } from "@/components/property-investor-analysis/sections/property-condition-section";
import { RentalLeasingOutlookSection, RENTAL_LEASING_GAP_EXPLANATION } from "@/components/property-investor-analysis/sections/rental-leasing-outlook-section";
import { Section8Section, SECTION_8_NOT_BUILT_EXPLANATION } from "@/components/property-investor-analysis/sections/section-8-section";
import type { PropertyCondition, PropertyFact } from "@/types/property";
import type { InvestorAnalysisValue } from "@/types/investment-profile";
import type { CategoryScoreResult } from "@/types/scoring";

function conditionFact(value: PropertyCondition | null, status: PropertyFact<PropertyCondition>["provenance"]["status"] = "confirmed"): PropertyFact<PropertyCondition> {
  return {
    value,
    provenance: { status, source: value === null ? null : "mock", retrievedAt: value === null ? null : "2026-01-01T00:00:00.000Z", confidence: null, selectionRule: value === null ? "no_data" : "single_source", selectionExplanation: "test fixture" },
    sourceValues: [],
  };
}

function assumptionValue<T>(value: T | null, status: InvestorAnalysisValue<T>["status"]): InvestorAnalysisValue<T> {
  return { value, status };
}

function section8Category(overrides: Partial<CategoryScoreResult> = {}): CategoryScoreResult {
  return {
    category: "section_8_suitability",
    status: "not_applicable",
    score: null,
    likelyRange: null,
    confidence: null,
    evidenceCoverage: null,
    reasoning: ["Section 8 suitability analysis is not built until a later milestone."],
    rubricVersion: "2026.07-v1",
    ...overrides,
  };
}

describe("NeighborhoodMarketSection", () => {
  it("shows the honest unavailable message about neighborhood/crime/school/walkability/market data", () => {
    render(<NeighborhoodMarketSection />);
    expect(screen.getByText(NEIGHBORHOOD_MARKET_REASON)).toBeInTheDocument();
    expect(NEIGHBORHOOD_MARKET_REASON.toLowerCase()).toContain("crime");
    expect(NEIGHBORHOOD_MARKET_REASON.toLowerCase()).toContain("school");
    expect(NEIGHBORHOOD_MARKET_REASON.toLowerCase()).toContain("walkability");
  });

  it("never invents a neighborhood conclusion (no rating, score, or grade rendered)", () => {
    render(<NeighborhoodMarketSection />);
    expect(screen.queryByText(/excellent|good|fair|poor|A\+|grade/i)).not.toBeInTheDocument();
  });
});

describe("FutureStrategiesSection", () => {
  it("shows the honest unavailable message about future-strategy analysis", () => {
    render(<FutureStrategiesSection />);
    expect(screen.getByText(FUTURE_STRATEGIES_REASON)).toBeInTheDocument();
  });

  it("never invents a refinance, hold, sell, BRRRR, or conversion recommendation", () => {
    render(<FutureStrategiesSection />);
    const text = screen.getByText(FUTURE_STRATEGIES_REASON).textContent!.toLowerCase();
    // The reason text is allowed to NAME these concepts while explaining they aren't modeled — it must never
    // recommend one. Assert no recommendation-shaped phrasing ("should", "recommended", "consider") appears.
    expect(text).not.toMatch(/\bshould\b|\brecommended\b|\bconsider (refinanc|hold|sell)/);
  });
});

describe("EnvironmentalRiskSection", () => {
  it("shows the honest unavailable message about environmental-risk data", () => {
    render(<EnvironmentalRiskSection />);
    expect(screen.getByText(ENVIRONMENTAL_RISK_REASON)).toBeInTheDocument();
  });

  it("explicitly does not imply that absence of data means low risk", () => {
    render(<EnvironmentalRiskSection />);
    const text = screen.getByText(ENVIRONMENTAL_RISK_REASON).textContent!;
    // The reason text explicitly negates the "no data = low risk" misreading, rather than staying silent on it.
    expect(text).toMatch(/does not indicate low risk/i);
  });
});

describe("PropertyConditionSection", () => {
  it("renders the condition value and its status/provenance when available", () => {
    render(<PropertyConditionSection condition={conditionFact("good", "confirmed")} />);
    expect(screen.getByText("Good")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
  });

  it("shows Not available honestly when condition is missing, never a fabricated value", () => {
    render(<PropertyConditionSection condition={conditionFact(null, "not_available")} />);
    expect(screen.getByText("Not available")).toBeInTheDocument();
    expect(screen.queryByText("Good")).not.toBeInTheDocument();
  });

  it("shows Not available when condition is undefined entirely", () => {
    render(<PropertyConditionSection condition={undefined} />);
    expect(screen.getByText("Not available")).toBeInTheDocument();
  });

  it("never infers repair needs, inspection results, or renovation cost beyond the explicit scope note naming (and disclaiming) them", () => {
    const { container } = render(<PropertyConditionSection condition={conditionFact("poor", "confirmed")} />);
    // The scope note ITSELF legitimately names these concepts while disclaiming them — stripping it out isolates
    // whether anything ELSE in the render makes a concrete claim about them.
    const withoutScopeNote = container.textContent!.replace(PROPERTY_CONDITION_SCOPE_NOTE, "");
    expect(withoutScopeNote).not.toMatch(/repair|inspection|renovation cost|\$/i);
  });
});

describe("RentalLeasingOutlookSection", () => {
  it("renders rent and vacancy values with their real provenance", () => {
    render(
      <RentalLeasingOutlookSection
        expectedMonthlyRent={assumptionValue(1450, "mock_estimate")}
        vacancyRatePercent={assumptionValue(5, "default_assumption")}
      />,
    );
    expect(screen.getByText("$1,450.00")).toBeInTheDocument();
    expect(screen.getByText("Mock estimate")).toBeInTheDocument();
    expect(screen.getByText("5.0%")).toBeInTheDocument();
    expect(screen.getByText("Default assumption")).toBeInTheDocument();
  });

  it("includes the missing rental-demand/time-to-lease explanation", () => {
    render(
      <RentalLeasingOutlookSection
        expectedMonthlyRent={assumptionValue(1450, "mock_estimate")}
        vacancyRatePercent={assumptionValue(5, "default_assumption")}
      />,
    );
    expect(screen.getByText(RENTAL_LEASING_GAP_EXPLANATION)).toBeInTheDocument();
  });

  it("shows Not available for rent/vacancy honestly, never a fabricated zero, when unavailable", () => {
    render(
      <RentalLeasingOutlookSection
        expectedMonthlyRent={assumptionValue<number>(null, "insufficient_data")}
        vacancyRatePercent={assumptionValue<number>(null, "insufficient_data")}
      />,
    );
    // Both null-value branches render "Not available" as the VALUE text; the status pill for "insufficient_data"
    // reads "Insufficient data" (distinct text), so exactly 2 "Not available" occurrences are expected here.
    expect(screen.getAllByText("Not available")).toHaveLength(2);
    expect(screen.getAllByText("Insufficient data")).toHaveLength(2);
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
    expect(screen.queryByText("0.0%")).not.toBeInTheDocument();
  });

  it("never creates a leasing score or demand forecast", () => {
    render(
      <RentalLeasingOutlookSection
        expectedMonthlyRent={assumptionValue(1450, "mock_estimate")}
        vacancyRatePercent={assumptionValue(5, "default_assumption")}
      />,
    );
    expect(screen.queryByText(/score|forecast|demand:/i)).not.toBeInTheDocument();
  });
});

describe("Section8Section", () => {
  it("renders status as Not applicable and suitability from the real category result", () => {
    render(<Section8Section section8Suitability={section8Category()} />);
    expect(screen.getAllByText("Not applicable")).toHaveLength(2); // status line + suitability's own ScoreValue pill
  });

  it("renders the category's existing reasoning verbatim", () => {
    render(<Section8Section section8Suitability={section8Category({ reasoning: ["Section 8 suitability analysis is not built until a later milestone."] })} />);
    expect(screen.getByText("Section 8 suitability analysis is not built until a later milestone.")).toBeInTheDocument();
  });

  it("states that Section 8 verification and suitability analysis are not yet built", () => {
    render(<Section8Section section8Suitability={section8Category()} />);
    expect(screen.getByText(SECTION_8_NOT_BUILT_EXPLANATION)).toBeInTheDocument();
  });

  it("never implies the property is approved, eligible, tenant-occupied, or inspected for Section 8, outside the explicit disclaimer negating it", () => {
    const { container } = render(<Section8Section section8Suitability={section8Category()} />);
    // SECTION_8_NOT_BUILT_EXPLANATION itself legitimately names these concepts while explicitly negating them —
    // stripping it out isolates whether anything ELSE in the render makes a positive claim about them.
    const withoutExplanation = container.textContent!.replace(SECTION_8_NOT_BUILT_EXPLANATION, "");
    expect(withoutExplanation).not.toMatch(/approved|eligible|tenant.occupied|inspected/i);
  });

  it("never calculates a payment standard or utility allowance, outside the explicit disclaimer negating it", () => {
    const { container } = render(<Section8Section section8Suitability={section8Category()} />);
    const withoutExplanation = container.textContent!.replace(SECTION_8_NOT_BUILT_EXPLANATION, "");
    expect(withoutExplanation).not.toMatch(/payment standard|utility allowance/i);
  });
});
