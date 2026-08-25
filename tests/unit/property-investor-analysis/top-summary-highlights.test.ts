import { describe, it, expect } from "vitest";
import { deriveTopSummaryHighlights, deriveMissingOrLowConfidenceNotes } from "@/components/property-investor-analysis/top-summary-highlights";
import type { CategoryScoreResult, PropertyScoreReport, ScoreStatus, ScoringCategory } from "@/types/scoring";
import type { InvestorFinancialCalculationResults, InvestorFinancialMetricResult } from "@/lib/investor-analysis/calculate-investor-financials";
import type { ComparableSalesResult } from "@/types/comparable-sale";

function category(
  category: ScoringCategory,
  status: ScoreStatus,
  score: number | null,
  reasoning: string[] = [],
): CategoryScoreResult {
  return { category, status, score, likelyRange: null, confidence: status === "scored" ? 0.8 : null, evidenceCoverage: status === "scored" ? 0.8 : null, reasoning, rubricVersion: "2026.07-v1" };
}

function scoreReport(categories: CategoryScoreResult[]): PropertyScoreReport {
  return {
    propertyId: "prop-test",
    categories,
    overall: {
      status: "scored",
      score: 70,
      likelyRange: null,
      confidence: 0.8,
      evidenceCoverage: 0.8,
      contributingCategories: ["cash_flow", "risk", "appreciation", "flip_potential"],
      unavailableCategories: [],
      rubricVersion: "2026.07-v1",
    },
    recommendation: "Worth further review",
    generatedAt: "2026-07-29T00:00:00.000Z",
  };
}

const ALL_SCORED = scoreReport([
  category("cash_flow", "scored", 80, ["Strong monthly cash flow."]),
  category("risk", "scored", 40, ["Below-average comps confidence."]),
  category("appreciation", "scored", 60, ["Moderate comps-implied value gap."]),
  category("flip_potential", "low_confidence", 55, ["Flip potential is capped at low confidence in Milestone 4."]),
  category("beginner_suitability", "scored", 65, ["Manageable complexity."]),
  category("balanced_deal_quality", "scored", 62, ["Balanced across cash flow and risk."]),
  category("section_8_suitability", "not_applicable", null, ["Section 8 suitability analysis is not built until a later milestone."]),
]);

describe("deriveTopSummaryHighlights — one item per category, capped at 2, never overlapping", () => {
  it("a category with three reasoning lines still creates only one rendered item (combining at most 2 lines, never 3)", () => {
    const oneEligible = scoreReport([
      category("cash_flow", "scored", 80, ["Line one.", "Line two.", "Line three."]),
      category("risk", "insufficient_data", null, []),
      category("appreciation", "insufficient_data", null, []),
      category("flip_potential", "insufficient_data", null, []),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    const { strengths } = deriveTopSummaryHighlights(oneEligible);
    expect(strengths).toHaveLength(1);
    expect(strengths[0]).toBe("Line one. Line two."); // combines the first 2 lines, drops the 3rd — verbatim, no rewriting
  });

  it("strengths never contains more than 2 final items, even with many eligible categories", () => {
    const { strengths } = deriveTopSummaryHighlights(ALL_SCORED);
    expect(strengths.length).toBeLessThanOrEqual(2);
  });

  it("risks never contains more than 2 final items, even with many eligible categories", () => {
    const { risks } = deriveTopSummaryHighlights(ALL_SCORED);
    expect(risks.length).toBeLessThanOrEqual(2);
  });

  it("with exactly 2 eligible categories, produces one distinct strength and one distinct risk", () => {
    const twoEligible = scoreReport([
      category("cash_flow", "scored", 80, ["Strong monthly cash flow."]),
      category("risk", "scored", 40, ["Below-average comps confidence."]),
      category("appreciation", "insufficient_data", null, []),
      category("flip_potential", "insufficient_data", null, []),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    const { strengths, risks } = deriveTopSummaryHighlights(twoEligible);
    expect(strengths).toEqual(["Strong monthly cash flow."]); // higher score (80)
    expect(risks).toEqual(["Below-average comps confidence."]); // lower score (40)
    expect(strengths[0]).not.toBe(risks[0]);
  });

  it("with exactly 3 eligible categories, the highest and lowest are distinct strength/risk and the middle is omitted from both", () => {
    const threeEligible = scoreReport([
      category("cash_flow", "scored", 80, ["Highest — cash flow."]),
      category("appreciation", "scored", 60, ["Middle — appreciation."]),
      category("risk", "scored", 40, ["Lowest — risk."]),
      category("flip_potential", "insufficient_data", null, []),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    const { strengths, risks } = deriveTopSummaryHighlights(threeEligible);
    expect(strengths).toEqual(["Highest — cash flow."]);
    expect(risks).toEqual(["Lowest — risk."]);
    // The middle category's reasoning must appear in neither list.
    expect(strengths.join(" ")).not.toContain("Middle — appreciation.");
    expect(risks.join(" ")).not.toContain("Middle — appreciation.");
  });

  it("with 4 or more eligible categories, produces the top 2 as strengths and the bottom 2 as risks, with no overlap", () => {
    // ALL_SCORED has 5 eligible categories, descending by score: cash_flow (80), beginner_suitability (65),
    // balanced_deal_quality (62), appreciation (60), risk (40) — flip_potential (low_confidence) is excluded since
    // scored categories exist. Top 2 = cash_flow, beginner_suitability. Bottom 2 (worst first) = risk, appreciation.
    // balanced_deal_quality (the 3rd-highest) is the one category dropped by this allocation.
    const { strengths, risks } = deriveTopSummaryHighlights(ALL_SCORED);

    expect(strengths).toEqual(["Strong monthly cash flow.", "Manageable complexity."]);
    expect(risks).toEqual(["Below-average comps confidence.", "Moderate comps-implied value gap."]);
  });

  it("with 4 or more eligible categories, the strength and risk lists share no category (no identical item in both)", () => {
    const { strengths, risks } = deriveTopSummaryHighlights(ALL_SCORED);
    expect(strengths.length).toBe(2);
    expect(risks.length).toBe(2);
    const overlap = strengths.filter((s) => risks.includes(s));
    expect(overlap).toEqual([]);
    // balanced_deal_quality (score 62, the 3rd-highest of 5) is the one category dropped by top-2/bottom-2 — its reasoning must appear in neither list.
    expect(strengths.join(" ")).not.toContain("Balanced across cash flow and risk.");
    expect(risks.join(" ")).not.toContain("Balanced across cash flow and risk.");
  });

  it("with exactly 1 eligible category, produces one strength and no fabricated risk", () => {
    const oneEligible = scoreReport([
      category("cash_flow", "scored", 80, ["Strong monthly cash flow."]),
      category("risk", "insufficient_data", null, []),
      category("appreciation", "insufficient_data", null, []),
      category("flip_potential", "insufficient_data", null, []),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    const { strengths, risks } = deriveTopSummaryHighlights(oneEligible);
    expect(strengths).toEqual(["Strong monthly cash flow."]);
    expect(risks).toEqual([]); // never a fabricated/duplicated risk when only 1 category is eligible
  });

  it("with 0 eligible categories, produces neither strengths nor risks", () => {
    const zeroEligible = scoreReport([
      category("cash_flow", "insufficient_data", null, []),
      category("risk", "insufficient_data", null, []),
      category("appreciation", "insufficient_data", null, []),
      category("flip_potential", "insufficient_data", null, []),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    const { strengths, risks } = deriveTopSummaryHighlights(zeroEligible);
    expect(strengths).toEqual([]);
    expect(risks).toEqual([]);
  });

  it("never includes section_8_suitability, even when it is the only high-scoring category", () => {
    const withHighSection8 = scoreReport([
      category("cash_flow", "insufficient_data", null, []),
      category("risk", "insufficient_data", null, []),
      category("appreciation", "insufficient_data", null, []),
      category("flip_potential", "insufficient_data", null, []),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "scored", 99, ["This must never surface as a strength."]),
    ]);

    const { strengths, risks } = deriveTopSummaryHighlights(withHighSection8);
    expect(strengths).toEqual([]);
    expect(risks).toEqual([]);
  });

  it("prefers scored categories over low_confidence ones when at least one scored category exists", () => {
    const { strengths, risks } = deriveTopSummaryHighlights(ALL_SCORED);
    // cash_flow (80) is the single highest scored category — its reasoning must appear.
    expect(strengths.join(" ")).toContain("Strong monthly cash flow.");
    // flip_potential is low_confidence, not scored, and scored categories exist — must be excluded from both lists.
    expect(strengths.join(" ")).not.toContain("Flip potential is capped");
    expect(risks.join(" ")).not.toContain("Flip potential is capped");
  });

  it("falls back to low_confidence categories only when zero categories are scored", () => {
    const allLowConfidenceReport = scoreReport([
      category("cash_flow", "low_confidence", 50, ["Thin cash-flow evidence."]),
      category("risk", "insufficient_data", null, []),
      category("appreciation", "low_confidence", 30, ["Thin appreciation evidence."]),
      category("flip_potential", "low_confidence", 20, ["Flip potential is capped at low confidence in Milestone 4."]),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    // 3 eligible (low_confidence, since zero are "scored"): cash_flow (50), appreciation (30), flip_potential (20).
    const { strengths, risks } = deriveTopSummaryHighlights(allLowConfidenceReport);
    expect(strengths).toEqual(["Thin cash-flow evidence."]); // highest (50)
    expect(risks).toEqual(["Flip potential is capped at low confidence in Milestone 4."]); // lowest (20)
  });

  it("orders deterministically with alphabetical tie-breaking when scores are equal", () => {
    const tied = scoreReport([
      category("cash_flow", "scored", 50, ["cash_flow reasoning"]),
      category("risk", "scored", 50, ["risk reasoning"]),
      category("appreciation", "insufficient_data", null, []),
      category("flip_potential", "insufficient_data", null, []),
      category("beginner_suitability", "insufficient_data", null, []),
      category("balanced_deal_quality", "insufficient_data", null, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    const { strengths, risks } = deriveTopSummaryHighlights(tied);
    // Tied at 50 — "cash_flow" sorts alphabetically before "risk", so with exactly 2 eligible, cash_flow (first in the
    // deterministic order) is the strength and risk is the risk. Re-running must produce the identical result.
    expect(strengths).toEqual(["cash_flow reasoning"]);
    expect(risks).toEqual(["risk reasoning"]);
    expect(deriveTopSummaryHighlights(tied)).toEqual({ strengths, risks });
  });

  it("never mutates the input PropertyScoreReport", () => {
    const before = JSON.parse(JSON.stringify(ALL_SCORED));
    deriveTopSummaryHighlights(ALL_SCORED);
    expect(ALL_SCORED).toEqual(before);
  });

  it("is deterministic across repeated calls with the same input", () => {
    const first = deriveTopSummaryHighlights(ALL_SCORED);
    const second = deriveTopSummaryHighlights(ALL_SCORED);
    expect(first).toEqual(second);
  });
});

describe("deriveMissingOrLowConfidenceNotes", () => {
  function financialMetric(status: "calculated" | "unavailable", reason?: string): InvestorFinancialMetricResult {
    return status === "calculated" ? { status: "calculated", value: 100 } : { status: "unavailable", reason: reason ?? "Missing required input." };
  }

  function allCalculatedFinancials(overrides: Partial<InvestorFinancialCalculationResults> = {}): InvestorFinancialCalculationResults {
    return {
      pricePerSquareFoot: financialMetric("calculated"),
      annualRentalIncome: financialMetric("calculated"),
      loanAmount: financialMetric("calculated"),
      monthlyMortgagePayment: financialMetric("calculated"),
      totalMonthlyOperatingExpenses: financialMetric("calculated"),
      totalAnnualOperatingExpenses: financialMetric("calculated"),
      monthlyNOI: financialMetric("calculated"),
      annualNOI: financialMetric("calculated"),
      monthlyCashFlow: financialMetric("calculated"),
      annualCashFlow: financialMetric("calculated"),
      capRate: financialMetric("calculated"),
      cashOnCashReturn: financialMetric("calculated"),
      ...overrides,
    };
  }

  function confidentComps(overrides: Partial<ComparableSalesResult> = {}): ComparableSalesResult {
    return {
      subjectPropertyId: "prop-test",
      comps: [],
      estimatedFairValue: 200000,
      likelyValueRange: { low: 190000, high: 210000 },
      rangeMethodology: "v1_heuristic_range",
      confidence: 0.9,
      evidenceCoverage: 0.9,
      status: "confident",
      ...overrides,
    };
  }

  it("includes a note for every category whose status is not scored", () => {
    const notes = deriveMissingOrLowConfidenceNotes({
      scoreReport: ALL_SCORED, // flip_potential is low_confidence, section_8_suitability is not_applicable
      financials: allCalculatedFinancials(),
      comps: confidentComps(),
    });

    expect(notes.some((n) => n.startsWith("Flip potential:"))).toBe(true);
    expect(notes.some((n) => n.startsWith("Section 8 suitability:"))).toBe(true);
    // Fully scored categories must never appear.
    expect(notes.some((n) => n.startsWith("Cash flow:"))).toBe(false);
  });

  it("includes an unavailable financial metric's own reason text, verbatim", () => {
    const notes = deriveMissingOrLowConfidenceNotes({
      scoreReport: ALL_SCORED,
      financials: allCalculatedFinancials({
        monthlyCashFlow: financialMetric("unavailable", "Missing required input: expectedMonthlyRent."),
      }),
      comps: confidentComps(),
    });

    expect(notes).toContain("Monthly cash flow: Missing required input: expectedMonthlyRent.");
  });

  it("includes a note when comps are not confident", () => {
    const notes = deriveMissingOrLowConfidenceNotes({
      scoreReport: ALL_SCORED,
      financials: allCalculatedFinancials(),
      comps: confidentComps({ status: "low_confidence" }),
    });

    expect(notes).toContain("Comparable sales: Low confidence");
  });

  it("deduplicates identical notes", () => {
    const duplicateStatusReport = scoreReport([
      category("cash_flow", "insufficient_data", null, []),
      category("risk", "insufficient_data", null, []),
      category("appreciation", "scored", 60, []),
      category("flip_potential", "scored", 60, []),
      category("beginner_suitability", "scored", 60, []),
      category("balanced_deal_quality", "scored", 60, []),
      category("section_8_suitability", "not_applicable", null, []),
    ]);

    const notes = deriveMissingOrLowConfidenceNotes({
      scoreReport: duplicateStatusReport,
      financials: allCalculatedFinancials(),
      comps: confidentComps(),
    });

    // "Cash flow: Insufficient data" and "Risk: Insufficient data" are distinct strings (different labels) — not expected to collide.
    // This asserts no accidental duplicate entries exist for either.
    expect(notes.filter((n) => n === "Cash flow: Insufficient data")).toHaveLength(1);
    expect(notes.filter((n) => n === "Risk: Insufficient data")).toHaveLength(1);
  });

  it("returns an empty list when every category is scored, every financial metric is calculated, and comps are confident", () => {
    const fullyClean = scoreReport([
      category("cash_flow", "scored", 80, []),
      category("risk", "scored", 40, []),
      category("appreciation", "scored", 60, []),
      category("flip_potential", "scored", 55, []),
      category("beginner_suitability", "scored", 65, []),
      category("balanced_deal_quality", "scored", 62, []),
    ]);
    // section_8_suitability omitted deliberately in this synthetic case to prove the empty-list behavior when literally nothing is a gap — real reports always include it, but this isolates the "nothing is missing" branch cleanly.

    const notes = deriveMissingOrLowConfidenceNotes({
      scoreReport: fullyClean,
      financials: allCalculatedFinancials(),
      comps: confidentComps(),
    });

    expect(notes).toEqual([]);
  });
});
