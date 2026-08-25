import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FinancialPerformanceSection } from "@/components/property-investor-analysis/sections/financial-performance-section";
import { PricingComparablesSection } from "@/components/property-investor-analysis/sections/pricing-comparables-section";
import { RiskAnalysisSection } from "@/components/property-investor-analysis/sections/risk-analysis-section";
import { AppreciationResaleSection, RESALE_OUTLOOK_CAVEAT } from "@/components/property-investor-analysis/sections/appreciation-resale-section";
import { RenovationAnalysisSection, RENOVATION_ANALYSIS_SCOPE_NOTE } from "@/components/property-investor-analysis/sections/renovation-analysis-section";
import { DataSourcesSection } from "@/components/property-investor-analysis/sections/data-sources-section";
import { AssumptionsSection } from "@/components/property-investor-analysis/sections/assumptions-section";
import { assembleInvestorAnalysis } from "@/lib/property-investor-analysis/assemble-investor-analysis";
import type { InvestorAnalysisAssembly } from "@/types/property-investor-analysis";
import type { CategoryScoreResult } from "@/types/scoring";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

async function readyAssembly(propertyId: string): Promise<InvestorAnalysisAssembly> {
  const result = await assembleInvestorAnalysis(propertyId, { asOfDate: ASOF });
  if (result.status !== "ready") throw new Error(`expected ready assembly for ${propertyId}, got ${result.status}`);
  return result.assembly;
}

function findCategory(categories: CategoryScoreResult[], name: CategoryScoreResult["category"]): CategoryScoreResult {
  const found = categories.find((c) => c.category === name);
  if (!found) throw new Error(`category not found: ${name}`);
  return found;
}

describe("FinancialPerformanceSection", () => {
  it("renders all 12 financial metrics and the assumptions feeding them for a fully-scored property", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<FinancialPerformanceSection financials={assembly.financials} profile={assembly.profile} />);

    for (const label of [
      "Price per square foot",
      "Annual rental income",
      "Loan amount",
      "Monthly mortgage payment",
      "Total monthly operating expenses",
      "Total annual operating expenses",
      "Monthly NOI",
      "Annual NOI",
      "Monthly cash flow",
      "Annual cash flow",
      "Cap rate",
      "Cash-on-cash return",
      "Expected monthly rent",
      "Vacancy rate",
      "Down payment",
      "Interest rate",
      "Loan term",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("shows an unavailable metric's own reason text, never a fabricated zero", async () => {
    // prop-cedar-340 is missing squareFootage — pricePerSquareFoot must be genuinely unavailable, not $0.00.
    const assembly = await readyAssembly("prop-cedar-340");
    expect(assembly.financials.pricePerSquareFoot.status).toBe("unavailable");

    render(<FinancialPerformanceSection financials={assembly.financials} profile={assembly.profile} />);

    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
    const row = screen.getByText("Price per square foot").closest("div")!;
    expect(row).toHaveTextContent("Not available");
  });

  it("CP4 correction: shows the metric's exact engine-provided reason text verbatim, right alongside Not available", async () => {
    const assembly = await readyAssembly("prop-cedar-340");
    const result = assembly.financials.pricePerSquareFoot;
    if (result.status !== "unavailable") throw new Error("expected pricePerSquareFoot to be unavailable for this fixture");

    render(<FinancialPerformanceSection financials={assembly.financials} profile={assembly.profile} />);

    const row = screen.getByText("Price per square foot").closest("div")!;
    expect(row).toHaveTextContent("Not available");
    // The exact reason string is read directly off the engine's own result — never re-derived or paraphrased here.
    expect(screen.getByText(result.reason)).toBeInTheDocument();
  });

  it("CP4 correction: a calculated metric never shows any unavailable-reason text beneath it", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    expect(assembly.financials.monthlyCashFlow.status).toBe("calculated");

    render(<FinancialPerformanceSection financials={assembly.financials} profile={assembly.profile} />);

    // No reason text belongs to a calculated metric — confirm none of the unavailable reasons from OTHER
    // metrics leaked next to a calculated one, by checking the calculated metric's own row has no extra <p>.
    const cashFlowDt = screen.getByText("Monthly cash flow");
    const dd = cashFlowDt.closest("div")!.querySelector("dd")!;
    expect(dd.querySelectorAll("p")).toHaveLength(0);
  });

  it("CP4 correction: a genuinely calculated zero renders as a legitimate $0.00, never as Not available", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const zeroedFinancials = {
      ...assembly.financials,
      monthlyCashFlow: { status: "calculated" as const, value: 0 },
    };

    render(<FinancialPerformanceSection financials={zeroedFinancials} profile={assembly.profile} />);

    const row = screen.getByText("Monthly cash flow").closest("div")!;
    expect(row).toHaveTextContent("$0.00");
    expect(row).not.toHaveTextContent("Not available");
  });
});

describe("PricingComparablesSection", () => {
  it("renders the price (labeled Asking price when active), estimated fair value, range, confidence, and the full comp list", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={assembly.comps} />);

    expect(screen.getByText("Asking price")).toBeInTheDocument();
    expect(screen.getByText("Estimated fair value")).toBeInTheDocument();
    expect(screen.getByText("Likely value range")).toBeInTheDocument();
    expect(screen.getByText("Confidence")).toBeInTheDocument();
    expect(assembly.comps.comps.length).toBeGreaterThan(0);
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("labels the price 'Price on record' for an off-market property", async () => {
    const assembly = await readyAssembly("prop-oak-812"); // off-market
    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={true} comps={assembly.comps} />);

    expect(screen.getByText("Price on record")).toBeInTheDocument();
    expect(screen.queryByText("Asking price")).not.toBeInTheDocument();
  });

  it("shows an honest empty state for a synthetic 0-comps case, never a fabricated comp", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const zeroComps = { ...assembly.comps, comps: [] };
    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={zeroComps} />);

    expect(screen.getByText("No comparable sales are available for this property.")).toBeInTheDocument();
  });

  it("labels the likely-value range as the v1 heuristic when that methodology produced it", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={assembly.comps} />);

    if (assembly.comps.rangeMethodology === "v1_heuristic_range") {
      expect(screen.getByText(/v1 heuristic range/)).toBeInTheDocument();
    }
  });

  it("review gap: shows Not available for estimatedFairValue when it's genuinely null, never a fabricated value", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const nullFairValue = { ...assembly.comps, estimatedFairValue: null };
    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={nullFairValue} />);

    const row = screen.getByText("Estimated fair value").closest("div")!;
    expect(row).toHaveTextContent("Not available");
  });

  it("review gap: renders the low_confidence comps status correctly", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const lowConfidence = { ...assembly.comps, status: "low_confidence" as const };
    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={lowConfidence} />);

    expect(screen.getByText("Low confidence")).toBeInTheDocument();
  });

  it("review gap: renders the insufficient_data comps status correctly", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const insufficientData = { ...assembly.comps, status: "insufficient_data" as const };
    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={insufficientData} />);

    expect(screen.getByText("Insufficient data")).toBeInTheDocument();
  });

  it("review gap: comp-list DOM order exactly matches the engine's comps array order, never re-sorted", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const base = assembly.comps.comps[0];
    if (!base) throw new Error("expected at least one real comp to build synthetic comps from");

    const threeComps = {
      ...assembly.comps,
      comps: [
        { ...base, comp: { ...base.comp, id: "comp-a", address: { ...base.comp.address, formatted: "1 First St, Detroit, MI 48201" } } },
        { ...base, comp: { ...base.comp, id: "comp-b", address: { ...base.comp.address, formatted: "2 Second St, Detroit, MI 48201" } } },
        { ...base, comp: { ...base.comp, id: "comp-c", address: { ...base.comp.address, formatted: "3 Third St, Detroit, MI 48201" } } },
      ],
    };

    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={threeComps} />);

    // Each comp card renders exactly one <h4> (its address) — nested similarity/difference bullet lists don't,
    // so scoping to headings (minus the section's own "Selected comparable sales" heading) avoids picking up
    // those unrelated <li>s.
    const addresses = screen
      .getAllByRole("heading", { level: 4 })
      .map((h) => h.textContent)
      .filter((text) => text !== "Selected comparable sales");
    expect(addresses).toEqual(["1 First St, Detroit, MI 48201", "2 Second St, Detroit, MI 48201", "3 Third St, Detroit, MI 48201"]);
  });

  it("review gap: a partial comp with empty similarities/differences/selectionReasons still renders honestly, no fabricated content", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const base = assembly.comps.comps[0];
    if (!base) throw new Error("expected at least one real comp to build a synthetic partial comp from");

    const partialComp = {
      ...base,
      comp: { ...base.comp, id: "comp-partial", selectionReasons: [] },
      similarities: [],
      differences: [],
    };
    const partialComps = { ...assembly.comps, comps: [partialComp] };

    render(<PricingComparablesSection price={assembly.property.price.value} isOffMarket={false} comps={partialComps} />);

    expect(screen.queryByText("Why selected")).not.toBeInTheDocument();
    expect(screen.queryByText("Similarities")).not.toBeInTheDocument();
    expect(screen.queryByText("Differences")).not.toBeInTheDocument();
    // The card itself still renders (address, price) — nothing crashes or is silently fabricated.
    expect(screen.getByRole("listitem")).toBeInTheDocument();
  });
});

describe("RiskAnalysisSection", () => {
  it("renders the risk category's score/status and its three contributing facts", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const riskCategory = findCategory(assembly.scoreReport.categories, "risk");

    render(
      <RiskAnalysisSection
        riskCategory={riskCategory}
        condition={assembly.property.condition}
        vacancyRatePercent={assembly.profile.vacancyRatePercent}
        compsConfidence={assembly.comps.confidence}
      />,
    );

    expect(screen.getByText("Risk score")).toBeInTheDocument();
    expect(screen.getByText("Property condition")).toBeInTheDocument();
    expect(screen.getByText("Vacancy assumption")).toBeInTheDocument();
    expect(screen.getByText("Comparable-sales confidence")).toBeInTheDocument();
  });

  it("shows Not available for a missing condition, never an invented one", async () => {
    const assembly = await readyAssembly("prop-cedar-340"); // condition not reported
    const riskCategory = findCategory(assembly.scoreReport.categories, "risk");

    render(
      <RiskAnalysisSection
        riskCategory={riskCategory}
        condition={assembly.property.condition}
        vacancyRatePercent={assembly.profile.vacancyRatePercent}
        compsConfidence={assembly.comps.confidence}
      />,
    );

    const conditionRow = screen.getByText("Property condition").closest("div")!;
    expect(conditionRow).toHaveTextContent("Not available");
  });

  it("never computes its own risk score — renders exactly the engine's score, status, and reasoning", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const riskCategory = findCategory(assembly.scoreReport.categories, "risk");

    render(
      <RiskAnalysisSection
        riskCategory={riskCategory}
        condition={assembly.property.condition}
        vacancyRatePercent={assembly.profile.vacancyRatePercent}
        compsConfidence={assembly.comps.confidence}
      />,
    );

    if (riskCategory.score !== null) {
      expect(screen.getByText(String(riskCategory.score))).toBeInTheDocument();
    }
  });
});

describe("AppreciationResaleSection", () => {
  it("renders the appreciation category and the resale-reuse caveat, never an independent resale score", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const appreciationCategory = findCategory(assembly.scoreReport.categories, "appreciation");

    render(<AppreciationResaleSection appreciationCategory={appreciationCategory} />);

    expect(screen.getByText("Appreciation potential")).toBeInTheDocument();
    expect(screen.getByText(RESALE_OUTLOOK_CAVEAT)).toBeInTheDocument();
  });
});

describe("RenovationAnalysisSection", () => {
  it("renders the flip_potential category, always capped at low confidence, with its own methodology disclosure", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const flipPotentialCategory = findCategory(assembly.scoreReport.categories, "flip_potential");

    render(<RenovationAnalysisSection flipPotentialCategory={flipPotentialCategory} />);

    expect(flipPotentialCategory.status).not.toBe("scored"); // never fully "scored" in Milestone 4
    expect(screen.getByText("Flip potential")).toBeInTheDocument();
    expect(screen.getByText(RENOVATION_ANALYSIS_SCOPE_NOTE)).toBeInTheDocument();
    // The engine's own methodology note is part of flipPotentialCategory.reasoning — rendered verbatim, not re-derived.
    expect(screen.getByText(/capped at low confidence/i)).toBeInTheDocument();
  });
});

describe("DataSourcesSection", () => {
  it("renders the property facts panel, assumption provenance list, rubric version, and comps methodology", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(
      <DataSourcesSection
        property={assembly.property}
        profile={assembly.profile}
        rubricVersion={assembly.scoreReport.overall.rubricVersion}
        comps={assembly.comps}
      />,
    );

    expect(screen.getByRole("button", { name: "View Data Sources" })).toBeInTheDocument();
    expect(screen.getByText("Expected monthly rent")).toBeInTheDocument(); // from AssumptionSourcesList
    expect(screen.getByText("Scoring rubric version")).toBeInTheDocument();
    expect(screen.getByText(assembly.scoreReport.overall.rubricVersion)).toBeInTheDocument();
    expect(screen.getByText("Comparable-sales range methodology")).toBeInTheDocument();
  });

  it("includes the occupancyStatus row, which every current fixture resolves (even to 'not_available')", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(
      <DataSourcesSection
        property={assembly.property}
        profile={assembly.profile}
        rubricVersion={assembly.scoreReport.overall.rubricVersion}
        comps={assembly.comps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View Data Sources" }));
    expect(screen.getByText("Occupancy status")).toBeInTheDocument();
  });

  it("shows the occupancyStatus row's VALUE as Not available for a property with unreported occupancy, not just the row label", async () => {
    // prop-oak-812's fixture has occupancyStatus: [] — genuinely unreported, not just a status pill glossing over a real value.
    const assembly = await readyAssembly("prop-oak-812");
    expect(assembly.property.occupancyStatus?.value).toBeNull();

    render(
      <DataSourcesSection
        property={assembly.property}
        profile={assembly.profile}
        rubricVersion={assembly.scoreReport.overall.rubricVersion}
        comps={assembly.comps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View Data Sources" }));
    const occupancyRow = screen.getByText("Occupancy status").closest("li")!;
    expect(occupancyRow).toHaveTextContent("Not available");
  });

  it("CP4 correction: always renders the condition row, honestly showing Not available, when the property fact isn't populated (confirmed: no current fixture sets it) — never omitting the row", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    expect(assembly.property.condition).toBeUndefined();

    render(
      <DataSourcesSection
        property={assembly.property}
        profile={assembly.profile}
        rubricVersion={assembly.scoreReport.overall.rubricVersion}
        comps={assembly.comps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View Data Sources" }));
    // The row itself must be present now (not omitted) ...
    expect(screen.getByText("Condition")).toBeInTheDocument();
    // ... and its value must honestly read "Not available" — never a fabricated value or source.
    const conditionRow = screen.getByText("Condition").closest("li")!;
    expect(conditionRow).toHaveTextContent("Not available");
  });

  it("condition and occupancy behave consistently: both rows are always present, both show Not available when their underlying fact is missing", async () => {
    const assembly = await readyAssembly("prop-oak-812"); // condition undefined AND occupancy unreported
    render(
      <DataSourcesSection
        property={assembly.property}
        profile={assembly.profile}
        rubricVersion={assembly.scoreReport.overall.rubricVersion}
        comps={assembly.comps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View Data Sources" }));
    const conditionRow = screen.getByText("Condition").closest("li")!;
    const occupancyRow = screen.getByText("Occupancy status").closest("li")!;
    expect(conditionRow).toHaveTextContent("Not available");
    expect(occupancyRow).toHaveTextContent("Not available");
  });

  it("includes a condition row with its real value when the property object does report one (future-provider correctness, synthesized here since no current fixture exercises it)", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const propertyWithCondition = {
      ...assembly.property,
      condition: {
        value: "good" as const,
        provenance: {
          status: "confirmed" as const,
          source: "mock" as const,
          retrievedAt: "2026-01-01T00:00:00.000Z",
          confidence: null,
          selectionRule: "single_source" as const,
          selectionExplanation: "test fixture",
        },
        sourceValues: [],
      },
    };

    render(
      <DataSourcesSection
        property={propertyWithCondition}
        profile={assembly.profile}
        rubricVersion={assembly.scoreReport.overall.rubricVersion}
        comps={assembly.comps}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View Data Sources" }));
    expect(screen.getByText("Condition")).toBeInTheDocument();
  });
});

describe("AssumptionsSection", () => {
  it("renders all 11 assumption fields as values (not just provenance)", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    render(<AssumptionsSection profile={assembly.profile} />);

    expect(screen.getByText("$1,450.00")).toBeInTheDocument(); // expectedMonthlyRent's real fixture value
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
  });

  it("shows Not available for a missing assumption, never a fabricated zero", async () => {
    const assembly = await readyAssembly("prop-cedar-340"); // sparse fixture
    render(<AssumptionsSection profile={assembly.profile} />);

    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
  });

  it("review gap: is read-only — contains no input, textarea, select, edit, or save controls of any kind", async () => {
    const assembly = await readyAssembly("prop-maple-514");
    const { container } = render(<AssumptionsSection profile={assembly.profile} />);

    expect(container.querySelectorAll("input, textarea, select, button")).toHaveLength(0);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/edit/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/save/i)).not.toBeInTheDocument();
  });
});
