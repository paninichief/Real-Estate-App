import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  TopSummary,
  TOTAL_CASH_REQUIRED_EXPLANATION,
  DOWN_PAYMENT_CAVEAT,
  OFF_MARKET_RECOMMENDATION_QUALIFICATION,
  LEASING_OUTLOOK_UNAVAILABLE,
  RESALE_OUTLOOK_CAVEAT,
  NO_MISSING_INFO_MESSAGE,
} from "@/components/property-investor-analysis/top-summary";
import { assembleInvestorAnalysis } from "@/lib/property-investor-analysis/assemble-investor-analysis";
import type { InvestorAnalysisAssembly } from "@/types/property-investor-analysis";
import type { CategoryScoreResult, PropertyScoreReport, ScoringCategory } from "@/types/scoring";
import type { InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

async function readyAssembly(propertyId: string): Promise<InvestorAnalysisAssembly> {
  const result = await assembleInvestorAnalysis(propertyId, { asOfDate: ASOF });
  if (result.status !== "ready") throw new Error(`expected ready assembly for ${propertyId}, got ${result.status}`);
  return result.assembly;
}

function withPrice(assembly: InvestorAnalysisAssembly, price: number | null): InvestorAnalysisAssembly {
  return { ...assembly, property: { ...assembly.property, price: { ...assembly.property.price, value: price } } };
}

function withEstimatedFairValue(assembly: InvestorAnalysisAssembly, value: number | null): InvestorAnalysisAssembly {
  return { ...assembly, comps: { ...assembly.comps, estimatedFairValue: value } };
}

const ALL_CATEGORIES: ScoringCategory[] = [
  "cash_flow",
  "risk",
  "appreciation",
  "flip_potential",
  "beginner_suitability",
  "balanced_deal_quality",
  "section_8_suitability",
];

/** A synthetic, fully-scored report — every category "scored" (including section_8_suitability, unrealistic in real production but a legitimate synthetic case for proving the component's own "everything is available" rendering branch works). */
function cleanScoreReport(propertyId: string): PropertyScoreReport {
  const categories: CategoryScoreResult[] = ALL_CATEGORIES.map((category) => ({
    category,
    status: "scored",
    score: 70,
    likelyRange: null,
    confidence: 0.9,
    evidenceCoverage: 0.9,
    reasoning: [],
    rubricVersion: "test",
  }));
  return {
    propertyId,
    categories,
    overall: {
      status: "scored",
      score: 70,
      likelyRange: null,
      confidence: 0.9,
      evidenceCoverage: 0.9,
      contributingCategories: ["cash_flow", "risk", "appreciation", "flip_potential"],
      unavailableCategories: [],
      rubricVersion: "test",
    },
    recommendation: "Strong candidate",
    generatedAt: "2026-07-29T00:00:00.000Z",
  };
}

function allCalculatedFinancials(): InvestorFinancialCalculationResults {
  const calculated = { status: "calculated" as const, value: 100 };
  return {
    pricePerSquareFoot: calculated,
    annualRentalIncome: calculated,
    loanAmount: calculated,
    monthlyMortgagePayment: calculated,
    totalMonthlyOperatingExpenses: calculated,
    totalAnnualOperatingExpenses: calculated,
    monthlyNOI: calculated,
    annualNOI: calculated,
    monthlyCashFlow: calculated,
    annualCashFlow: calculated,
    capRate: calculated,
    cashOnCashReturn: calculated,
  };
}

/** Overrides financials/comps/scoreReport so `deriveMissingOrLowConfidenceNotes` genuinely returns an empty list — proving the component's own honest "clean" rendering branch, not just the pure helper's. */
function withEverythingClean(assembly: InvestorAnalysisAssembly): InvestorAnalysisAssembly {
  return {
    ...assembly,
    financials: allCalculatedFinancials(),
    comps: { ...assembly.comps, status: "confident" },
    scoreReport: cleanScoreReport(assembly.property.id),
  };
}

describe("TopSummary — active listing wording", () => {
  it("labels the price 'Asking price' and the comparison 'Estimated fair value versus asking price'", async () => {
    // prop-maple-514 is an active listing (not among the three off-market fixtures).
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    expect(screen.getByText("Asking price")).toBeInTheDocument();
    expect(screen.getByText("Estimated fair value versus asking price")).toBeInTheDocument();
    expect(screen.queryByText("Price on record")).not.toBeInTheDocument();
    expect(screen.queryByText(OFF_MARKET_RECOMMENDATION_QUALIFICATION)).not.toBeInTheDocument();
  });
});

describe("TopSummary — off-market wording", () => {
  it("labels the price 'Price on record' and the comparison 'Estimated fair value versus price on record', and shows the recommendation qualification, when a price exists", async () => {
    const assembly = await readyAssembly("prop-oak-812"); // off-market, has a recorded price
    render(<TopSummary assembly={assembly} isOffMarket={true} />);

    expect(screen.getByText("Price on record")).toBeInTheDocument();
    expect(screen.getByText("Estimated fair value versus price on record")).toBeInTheDocument();
    expect(screen.queryByText("Asking price")).not.toBeInTheDocument();
    expect(screen.getByText(OFF_MARKET_RECOMMENDATION_QUALIFICATION)).toBeInTheDocument();
  });

  it("shows Not available for the price and the price difference when an off-market property has no recorded price", async () => {
    const assembly = withPrice(await readyAssembly("prop-oak-812"), null);
    render(<TopSummary assembly={assembly} isOffMarket={true} />);

    const priceRow = screen.getByText("Price on record").closest("div")!;
    expect(priceRow).toHaveTextContent("Not available");

    const diffRow = screen.getByText("Estimated fair value versus price on record").closest("div")!;
    expect(diffRow).toHaveTextContent("Not available");
  });
});

describe("TopSummary — price difference wording", () => {
  it("shows '$X above asking price' when the fair value is higher than the price", async () => {
    const base = await readyAssembly("prop-maple-514");
    const assembly = withEstimatedFairValue(withPrice(base, 100000), 150000);
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    expect(screen.getByText("$50,000.00 above asking price")).toBeInTheDocument();
  });

  it("shows '$X below asking price' when the fair value is lower than the price", async () => {
    const base = await readyAssembly("prop-maple-514");
    const assembly = withEstimatedFairValue(withPrice(base, 150000), 100000);
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    expect(screen.getByText("$50,000.00 below asking price")).toBeInTheDocument();
  });

  it("shows 'Matches asking price' when the fair value equals the price exactly", async () => {
    const base = await readyAssembly("prop-maple-514");
    const assembly = withEstimatedFairValue(withPrice(base, 125000), 125000);
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    expect(screen.getByText("Matches asking price")).toBeInTheDocument();
  });

  it("shows Not available when the estimated fair value is missing", async () => {
    const base = await readyAssembly("prop-maple-514");
    const assembly = withEstimatedFairValue(withPrice(base, 125000), null);
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    const diffRow = screen.getByText("Estimated fair value versus asking price").closest("div")!;
    expect(diffRow).toHaveTextContent("Not available");
  });

  it("shows Not available when the price is missing", async () => {
    const base = await readyAssembly("prop-maple-514");
    const assembly = withEstimatedFairValue(withPrice(base, null), 150000);
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    const diffRow = screen.getByText("Estimated fair value versus asking price").closest("div")!;
    expect(diffRow).toHaveTextContent("Not available");
  });
});

describe("TopSummary — total cash required", () => {
  it("always shows Not available with the approved explanation, never the down payment value", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    const row = screen.getByText("Total cash required").closest("div")!;
    expect(row).toHaveTextContent("Not available");
    expect(row).toHaveTextContent(TOTAL_CASH_REQUIRED_EXPLANATION);
  });
});

describe("TopSummary — down payment", () => {
  it("shows the correct value, its real provenance label, and the approved caveat", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    const row = screen.getByText("Down payment").closest("div")!;
    const { downPayment: value } = assembly.financialInputs.inputs;
    const { downPayment: provenance } = assembly.financialInputs.provenance;
    expect(value).not.toBeNull();

    const formatted = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value!);
    expect(row).toHaveTextContent(formatted);
    expect(row).toHaveTextContent(DOWN_PAYMENT_CAVEAT);
    // Exact existing provenance label — never a component-invented string.
    expect(provenance).toBe("default_assumption");
    expect(row).toHaveTextContent("Default assumption");
  });

  it("shows Not available when the down payment amount itself is unavailable", async () => {
    const base = await readyAssembly("prop-maple-514");
    const assembly: InvestorAnalysisAssembly = {
      ...base,
      financialInputs: {
        ...base.financialInputs,
        inputs: { ...base.financialInputs.inputs, downPayment: null },
      },
    };
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    const row = screen.getByText("Down payment").closest("div")!;
    expect(row).toHaveTextContent("Not available");
  });
});

describe("TopSummary — resale outlook", () => {
  it("reuses the appreciation category's score and shows the caveat, never rendering an independent score", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    const appreciationCategory = assembly.scoreReport.categories.find((c) => c.category === "appreciation")!;
    const resaleRow = screen.getByText("Resale outlook").closest("div")!;
    expect(resaleRow).toHaveTextContent(RESALE_OUTLOOK_CAVEAT);
    if (appreciationCategory.score !== null) {
      expect(resaleRow).toHaveTextContent(String(appreciationCategory.score));
    }

    // Appears exactly twice: once under "Appreciation potential", once under "Resale outlook" — never a third, independently computed score.
    if (appreciationCategory.score !== null) {
      expect(screen.getAllByText(String(appreciationCategory.score))).toHaveLength(2);
    }
  });
});

describe("TopSummary — leasing outlook", () => {
  it("shows the approved unavailable wording", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    expect(screen.getByText(LEASING_OUTLOOK_UNAVAILABLE)).toBeInTheDocument();
  });
});

describe("TopSummary — Section 8", () => {
  it("shows status as Not applicable and renders the section_8_suitability category's own (always not_applicable) result for suitability", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    const statusRow = screen.getByText("Section 8 status").closest("div")!;
    expect(statusRow).toHaveTextContent("Not applicable");

    const suitabilityRow = screen.getByText("Section 8 suitability").closest("div")!;
    expect(suitabilityRow).toHaveTextContent("Not applicable");

    const section8Category = assembly.scoreReport.categories.find((c) => c.category === "section_8_suitability")!;
    expect(section8Category.status).toBe("not_applicable");
  });
});

describe("TopSummary — general", () => {
  it("renders every required summary label", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    for (const label of [
      "Overall investor score",
      "Likely score range",
      "Recommendation",
      "Asking price",
      "Estimated fair value",
      "Estimated fair value versus asking price",
      "Monthly cash flow",
      "Annual cash flow",
      "Cap rate",
      "Cash-on-cash return",
      "Total cash required",
      "Down payment",
      "Expected rent",
      "Risk level",
      "Appreciation potential",
      "Leasing outlook",
      "Resale outlook",
      "Section 8 status",
      "Section 8 suitability",
      "Main strengths",
      "Main risks",
      "Missing or low-confidence information",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("never renders an unavailable value as a fabricated zero", async () => {
    // prop-cedar-340 is the deliberately sparse fixture (missing bedrooms/bathrooms/squareFootage/occupancy).
    const assembly = await readyAssembly("prop-cedar-340");
    render(<TopSummary assembly={assembly} isOffMarket={true} />);

    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
    expect(screen.queryByText("0.00%")).not.toBeInTheDocument();
  });

  it("preserves the exact real provenance label for a mock/default-derived financial metric", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    // prop-maple-514's expectedMonthlyRent fixture is mockEstimate(1450, ...) — status "mock_estimate", which
    // INVESTOR_INPUT_STATUS_LABELS maps to the exact string "Mock estimate". Assert that exact label is visible,
    // not merely that some text differs from the bare "Expected rent" label.
    expect(assembly.profile.expectedMonthlyRent.status).toBe("mock_estimate");
    const expectedRentRow = screen.getByText("Expected rent").closest("div")!;
    expect(expectedRentRow).toHaveTextContent("Mock estimate");
  });

  it("renders the honest 'no missing or low-confidence information' message when every category, financial metric, and comps result is clean", async () => {
    const assembly = withEverythingClean(await readyAssembly("prop-maple-514"));
    render(<TopSummary assembly={assembly} isOffMarket={false} />);

    expect(screen.getByText(NO_MISSING_INFO_MESSAGE)).toBeInTheDocument();
  });
});
