import { describe, expect, it } from "vitest";
import {
  buildMatchReasons,
  computeMatchScore,
  deriveEmphasizedCategories,
  deriveWrittenOrFilterCategories,
  buildEmphasisSignals,
  computeTieredMatchScore,
  type TieredEmphasisInput,
} from "@/lib/investor-search/match-score";
import type { InvestorSearchCriteria } from "@/types/investor-search";
import type { PropertyScoreReport } from "@/types/scoring";
import { buildPropertyContext } from "./test-helpers";

function baseCriteria(overrides: Partial<InvestorSearchCriteria> = {}): InvestorSearchCriteria {
  return { rawQuery: "", unrecognizedTerms: [], ...overrides };
}

describe("deriveEmphasizedCategories", () => {
  it("maps each explicit preference to its documented scoring category", () => {
    expect(deriveEmphasizedCategories(baseCriteria({ lowerRisk: true }))).toEqual(["risk"]);
    expect(deriveEmphasizedCategories(baseCriteria({ appreciationFocus: true }))).toEqual(["appreciation"]);
    expect(deriveEmphasizedCategories(baseCriteria({ fixAndFlipFocus: true }))).toEqual(["flip_potential"]);
    expect(deriveEmphasizedCategories(baseCriteria({ beginnerFriendly: true }))).toEqual(["beginner_suitability"]);
  });

  it("maps every cash-flow-adjacent signal (positiveCashFlow, exact cash flow/cap rate/CoC, longTermRental) to cash_flow", () => {
    expect(deriveEmphasizedCategories(baseCriteria({ positiveCashFlow: true }))).toEqual(["cash_flow"]);
    expect(deriveEmphasizedCategories(baseCriteria({ minMonthlyCashFlow: 200 }))).toEqual(["cash_flow"]);
    expect(deriveEmphasizedCategories(baseCriteria({ minCapRatePercent: 6 }))).toEqual(["cash_flow"]);
    expect(deriveEmphasizedCategories(baseCriteria({ minCashOnCashReturnPercent: 8 }))).toEqual(["cash_flow"]);
    expect(deriveEmphasizedCategories(baseCriteria({ longTermRental: true }))).toEqual(["cash_flow"]);
  });

  it("defaults to balanced_deal_quality when no goal signal is present at all", () => {
    expect(deriveEmphasizedCategories(baseCriteria())).toEqual(["balanced_deal_quality"]);
  });

  it("combines multiple simultaneous preferences into a deduplicated set", () => {
    const result = deriveEmphasizedCategories(baseCriteria({ lowerRisk: true, appreciationFocus: true, positiveCashFlow: true }));
    expect(result).toHaveLength(3);
    expect(result).toEqual(expect.arrayContaining(["risk", "appreciation", "cash_flow"]));
  });
});

type TestScoreStatus = "scored" | "low_confidence" | "insufficient_data";

function makeCategory(
  category: PropertyScoreReport["categories"][number]["category"],
  score: number | null,
  status: TestScoreStatus = "scored",
  confidence?: number,
): PropertyScoreReport["categories"][number] {
  return {
    category,
    status,
    score,
    likelyRange: null,
    confidence: score !== null ? (confidence ?? 1) : null,
    evidenceCoverage: score !== null ? 1 : null,
    reasoning: [],
    rubricVersion: "test-rubric-v1",
  };
}

function makeOverall(score: number | null, status: TestScoreStatus = "scored", confidence?: number): PropertyScoreReport["overall"] {
  return {
    status,
    score,
    likelyRange: null,
    confidence: score !== null ? (confidence ?? 1) : null,
    evidenceCoverage: score !== null ? 1 : null,
    contributingCategories: [],
    unavailableCategories: [],
    rubricVersion: "test-rubric-v1",
  };
}

function makeReport(overrides: Partial<PropertyScoreReport> = {}): PropertyScoreReport {
  return {
    propertyId: "prop-test",
    categories: [],
    overall: makeOverall(null, "insufficient_data"),
    recommendation: "Insufficient data",
    generatedAt: "2026-07-29T00:00:00.000Z",
    ...overrides,
  };
}

describe("computeMatchScore — Batch 1A section D confidence-aware formula", () => {
  it("returns matchScoreStatus 'insufficient_data' (null score/confidence, 0 evidence coverage) when neither the overall score nor any emphasized category has data", () => {
    const report = makeReport({ overall: makeOverall(null, "insufficient_data") });
    const result = computeMatchScore(report, ["cash_flow"]);
    expect(result).toEqual({
      matchScore: null,
      matchScoreStatus: "insufficient_data",
      matchScoreConfidence: null,
      matchScoreEvidenceCoverage: 0,
    });
  });

  it("all intended signals present with full confidence: evidenceCoverage=1, matchScoreConfidence=1, matchScore equals the plain weighted average", () => {
    const report = makeReport({
      overall: makeOverall(80, "scored", 1),
      categories: [makeCategory("cash_flow", 60, "scored", 1), makeCategory("risk", 100, "scored", 1)],
    });
    const result = computeMatchScore(report, ["cash_flow", "risk"]);
    // rawQuality = 0.4*80 + 0.3*60 + 0.3*100 = 32 + 18 + 30 = 80; full confidence leaves it unchanged.
    expect(result.matchScoreEvidenceCoverage).toBe(1);
    expect(result.matchScoreConfidence).toBe(1);
    expect(result.matchScore).toBe(80);
    expect(result.matchScoreStatus).toBe("scored");
  });

  it("only the overall score present (no emphasized category has data): evidenceCoverage stops at 0.4, confidence and matchScore shrink proportionally", () => {
    const report = makeReport({
      overall: makeOverall(90, "scored", 1),
      categories: [makeCategory("cash_flow", null, "insufficient_data")],
    });
    const result = computeMatchScore(report, ["cash_flow"]);
    expect(result.matchScoreEvidenceCoverage).toBeCloseTo(0.4, 10);
    // rawQuality = 90 (renormalized over just the overall signal); matchScoreConfidence = 0.4 * 1 = 0.4.
    expect(result.matchScoreConfidence).toBeCloseTo(0.4, 10);
    expect(result.matchScore).toBe(Math.round(90 * 0.4));
    expect(result.matchScoreStatus).toBe("low_confidence"); // 0.4 < LOW_CONFIDENCE_THRESHOLD
  });

  it("only one emphasized category present (no overall score): evidenceCoverage stops at 0.6, never treats the missing overall signal as zero performance", () => {
    const report = makeReport({
      overall: makeOverall(null, "insufficient_data"),
      categories: [makeCategory("appreciation", 70, "scored", 1)],
    });
    const result = computeMatchScore(report, ["appreciation"]);
    expect(result.matchScoreEvidenceCoverage).toBeCloseTo(0.6, 10);
    // rawQuality = 70 (renormalized over just the category signal, NOT dragged down by a phantom 0 for the missing overall).
    expect(result.matchScoreConfidence).toBeCloseTo(0.6, 10);
    expect(result.matchScore).toBe(Math.round(70 * 0.6));
  });

  it("low-confidence signals reduce matchScoreConfidence and matchScore even when evidenceCoverage is complete", () => {
    const fullConfidence = makeReport({
      overall: makeOverall(80, "scored", 1),
      categories: [makeCategory("cash_flow", 80, "scored", 1)],
    });
    const lowConfidence = makeReport({
      overall: makeOverall(80, "scored", 1),
      categories: [makeCategory("cash_flow", 80, "low_confidence", 0.3)],
    });
    const fullResult = computeMatchScore(fullConfidence, ["cash_flow"]);
    const lowResult = computeMatchScore(lowConfidence, ["cash_flow"]);
    expect(fullResult.matchScoreEvidenceCoverage).toBe(lowResult.matchScoreEvidenceCoverage); // same coverage
    expect(lowResult.matchScoreConfidence!).toBeLessThan(fullResult.matchScoreConfidence!);
    expect(lowResult.matchScore!).toBeLessThan(fullResult.matchScore!);
  });

  it("insufficient-data signals are excluded from the weighted averages entirely, never counted as zero performance", () => {
    const report = makeReport({
      overall: makeOverall(60, "scored", 1),
      categories: [makeCategory("risk", null, "insufficient_data")],
    });
    const result = computeMatchScore(report, ["risk"]);
    // If the missing risk score were treated as 0, rawQuality would be pulled below 60. It must not be.
    expect(result.matchScore).toBe(Math.round(60 * 0.4));
  });

  it("reduced evidence coverage (2 of 3 intended signals) is reflected exactly, not renormalized away", () => {
    const report = makeReport({
      overall: makeOverall(70, "scored", 1),
      categories: [makeCategory("cash_flow", 90, "scored", 1), makeCategory("risk", null, "insufficient_data")],
    });
    const result = computeMatchScore(report, ["cash_flow", "risk"]);
    // Intended: overall 0.4 + cash_flow 0.3 + risk 0.3 = 1.0 total; risk is missing, so coverage = 0.7.
    expect(result.matchScoreEvidenceCoverage).toBeCloseTo(0.7, 10);
  });

  it("clamps to the 0-100 range and rounds to an integer", () => {
    const report = makeReport({ overall: makeOverall(100, "scored", 1) });
    const result = computeMatchScore(report, []);
    expect(result.matchScore).not.toBeNull();
    expect(Number.isInteger(result.matchScore)).toBe(true);
    expect(result.matchScore!).toBeLessThanOrEqual(100);
    expect(result.matchScore!).toBeGreaterThanOrEqual(0);
  });

  it("is deterministic for the same report/categories", () => {
    const report = makeReport({
      overall: makeOverall(55, "scored", 0.8),
      categories: [makeCategory("appreciation", 40, "scored", 0.6)],
    });
    const first = computeMatchScore(report, ["appreciation"]);
    const second = computeMatchScore(report, ["appreciation"]);
    expect(first).toEqual(second);
  });

  it("does not allow one perfect but thin, low-confidence signal to produce a high-confidence match", () => {
    // Only the flip_potential category is emphasized, it scores a perfect 100, but Milestone 4 permanently
    // caps flip_potential at low_confidence (see scoring/engine.ts) — its own confidence here is 0.5.
    const report = makeReport({
      overall: makeOverall(null, "insufficient_data"),
      categories: [makeCategory("flip_potential", 100, "low_confidence", 0.5)],
    });
    const result = computeMatchScore(report, ["flip_potential"]);
    // evidenceCoverage = 0.6 (only the category counts), averageSignalConfidence = 0.5 -> matchScoreConfidence = 0.3.
    expect(result.matchScoreConfidence).toBeCloseTo(0.3, 10);
    expect(result.matchScore).toBe(Math.round(100 * 0.3)); // 30 — far from a "high-confidence" 100
    expect(result.matchScoreStatus).toBe("low_confidence");
  });

  it("works end-to-end against a real mock property's score report", async () => {
    const ctx = await buildPropertyContext("prop-maple-514");
    const emphasized = deriveEmphasizedCategories(baseCriteria({ lowerRisk: true }));
    const result = computeMatchScore(ctx.scoreReport, emphasized);
    if (ctx.scoreReport.overall.score !== null) {
      expect(result.matchScore).not.toBeNull();
      expect(result.matchScore!).toBeGreaterThanOrEqual(0);
      expect(result.matchScore!).toBeLessThanOrEqual(100);
      expect(result.matchScoreConfidence).not.toBeNull();
      expect(result.matchScoreConfidence!).toBeGreaterThanOrEqual(0);
      expect(result.matchScoreConfidence!).toBeLessThanOrEqual(1);
    }
  });
});

describe("deriveWrittenOrFilterCategories — Batch 5A-2 (Finding 2)", () => {
  it("maps the same preferences as deriveEmphasizedCategories, minus the balanced_deal_quality empty-set fallback", () => {
    expect(deriveWrittenOrFilterCategories(baseCriteria({ lowerRisk: true }))).toEqual(["risk"]);
    expect(deriveWrittenOrFilterCategories(baseCriteria())).toEqual([]); // no fallback — the caller decides what an empty written tier means
  });
});

describe("buildEmphasisSignals / computeTieredMatchScore — Batch 5A-2 (Finding 2: written-query ranking priority)", () => {
  it("REQUIRED EXAMPLE: written 'lower risk' + selected strategy Appreciation — written (0.45) dominates strategy (0.15), different categories", () => {
    const signals = buildEmphasisSignals({ writtenOrFilterCategories: ["risk"], strategyCategory: "appreciation" });
    expect(signals).toEqual(
      expect.arrayContaining([
        { category: null, source: "overall", weight: 0.4 },
        { category: "risk", source: "written_or_filter", weight: 0.45 },
        { category: "appreciation", source: "strategy", weight: 0.15 },
      ]),
    );
    expect(signals).toHaveLength(3);

    const report = makeReport({
      overall: makeOverall(80, "scored", 1),
      categories: [makeCategory("risk", 100, "scored", 1), makeCategory("appreciation", 0, "scored", 1)],
    });
    const result = computeTieredMatchScore(report, signals);
    // rawQuality = 0.4*80 + 0.45*100 + 0.15*0 = 32 + 45 + 0 = 77 — risk (written) visibly outweighs appreciation (strategy).
    expect(result.matchScore).toBe(77);
    expect(result.matchScoreEvidenceCoverage).toBeCloseTo(1, 10);
  });

  it("same category, both tiers present: combines to the full legacy 0.6 weight, never double-counted as two separate signals in the math", () => {
    const signals = buildEmphasisSignals({ writtenOrFilterCategories: ["appreciation"], strategyCategory: "appreciation" });
    expect(signals.filter((s) => s.category === "appreciation")).toHaveLength(2); // transparency list keeps both contributing entries...
    expect(
      signals.filter((s) => s.category === "appreciation").reduce((sum, s) => sum + s.weight, 0),
    ).toBeCloseTo(0.6, 10); // ...but their weights sum to the full pool

    const report = makeReport({
      overall: makeOverall(80, "scored", 1),
      categories: [makeCategory("appreciation", 100, "scored", 1)],
    });
    const result = computeTieredMatchScore(report, signals);
    // rawQuality = 0.4*80 + 0.6*100 = 32 + 60 = 92 — identical to a single un-tiered 0.6-weight signal.
    expect(result.matchScore).toBe(92);
  });

  it("only one source supplies an emphasis (written-only): gets the full 0.6 pool — numerically identical to computeMatchScore's own single-source behavior", () => {
    const signals = buildEmphasisSignals({ writtenOrFilterCategories: ["cash_flow"], strategyCategory: null });
    expect(signals).toEqual([
      { category: null, source: "overall", weight: 0.4 },
      { category: "cash_flow", source: "written_or_filter", weight: 0.6 },
    ]);

    const report = makeReport({ overall: makeOverall(80, "scored", 1), categories: [makeCategory("cash_flow", 60, "scored", 1)] });
    const tiered = computeTieredMatchScore(report, signals);
    const legacy = computeMatchScore(report, ["cash_flow"]);
    expect(tiered).toEqual(legacy);
  });

  it("only one source supplies an emphasis (strategy-only): also gets the full 0.6 pool, identical to computeMatchScore's single-source behavior", () => {
    const signals = buildEmphasisSignals({ writtenOrFilterCategories: [], strategyCategory: "risk" });
    expect(signals).toEqual([
      { category: null, source: "overall", weight: 0.4 },
      { category: "risk", source: "strategy", weight: 0.6 },
    ]);

    const report = makeReport({ overall: makeOverall(70, "scored", 1), categories: [makeCategory("risk", 90, "scored", 1)] });
    const tiered = computeTieredMatchScore(report, signals);
    const legacy = computeMatchScore(report, ["risk"]);
    expect(tiered).toEqual(legacy);
  });

  it("neither source supplies an emphasis: falls back to balanced_deal_quality at the full 0.6 pool, exactly like deriveEmphasizedCategories's own empty-set default", () => {
    const signals = buildEmphasisSignals({ writtenOrFilterCategories: [], strategyCategory: null });
    expect(signals).toEqual([
      { category: null, source: "overall", weight: 0.4 },
      { category: "balanced_deal_quality", source: "written_or_filter", weight: 0.6 },
    ]);
  });

  it("several written preferences present: the 0.45 written-tier pool splits evenly across them", () => {
    const signals = buildEmphasisSignals({ writtenOrFilterCategories: ["risk", "cash_flow"], strategyCategory: "appreciation" });
    const risk = signals.find((s) => s.category === "risk")!;
    const cashFlow = signals.find((s) => s.category === "cash_flow")!;
    const appreciation = signals.find((s) => s.category === "appreciation")!;
    expect(risk.weight).toBeCloseTo(0.225, 10);
    expect(cashFlow.weight).toBeCloseTo(0.225, 10);
    expect(appreciation.weight).toBeCloseTo(0.15, 10);
    expect(risk.weight + cashFlow.weight).toBeCloseTo(0.45, 10);
  });

  it("is deterministic for the same input", () => {
    const input: TieredEmphasisInput = { writtenOrFilterCategories: ["risk", "cash_flow"], strategyCategory: "appreciation" };
    expect(buildEmphasisSignals(input)).toEqual(buildEmphasisSignals(input));
  });
});

describe("buildMatchReasons", () => {
  it("prioritizes real (matched) hard-filter criteria first, never a non-matching one", () => {
    const report = makeReport({ overall: makeOverall(50) });
    const criteria = baseCriteria({ location: { detroit: true }, maxPrice: 200000 });
    const applied = [
      { key: "location", status: "applied" as const },
      { key: "maxPrice", status: "applied" as const, detail: "did not match" },
    ];
    const reasons = buildMatchReasons(report, criteria, [], applied);
    expect(reasons).toContainEqual({ text: "Located in Detroit" });
    expect(reasons.find((r) => r.text.toLowerCase().includes("priced"))).toBeUndefined();
  });

  it("surfaces a strong (>=70) emphasized category as a reason, and omits weak categories", () => {
    const strongReport = makeReport({ overall: makeOverall(50), categories: [makeCategory("cash_flow", 85)] });
    const weakReport = makeReport({ overall: makeOverall(50), categories: [makeCategory("cash_flow", 40)] });
    const strong = buildMatchReasons(strongReport, baseCriteria(), ["cash_flow"], []);
    const weak = buildMatchReasons(weakReport, baseCriteria(), ["cash_flow"], []);
    expect(strong).toContainEqual({ text: "Strong cash flow" });
    expect(weak.find((r) => r.text === "Strong cash flow")).toBeUndefined();
  });

  it("Batch 1A section D: never describes a low_confidence category as 'strong,' even with a perfect score", () => {
    // Mirrors flip_potential, which is permanently capped at low_confidence in Milestone 4 (scoring/engine.ts).
    const report = makeReport({
      overall: makeOverall(50),
      categories: [makeCategory("flip_potential", 100, "low_confidence", 0.5)],
    });
    const reasons = buildMatchReasons(report, baseCriteria(), ["flip_potential"], []);
    expect(reasons.find((r) => r.text === "Strong flip potential")).toBeUndefined();
  });

  it("Batch 1A section D: never describes a low_confidence overall score as 'strong,' even when high", () => {
    const report = makeReport({ overall: makeOverall(95, "low_confidence", 0.4) });
    const reasons = buildMatchReasons(report, baseCriteria(), [], []);
    expect(reasons.find((r) => r.text.includes("Strong overall investor score"))).toBeUndefined();
  });

  it("falls back to a strong overall score only when reasons are otherwise short of the max", () => {
    const report = makeReport({ overall: makeOverall(92) });
    const reasons = buildMatchReasons(report, baseCriteria(), [], []);
    expect(reasons).toContainEqual({ text: "Strong overall investor score (92)" });
  });

  it("never returns more than 3 reasons", () => {
    const report = makeReport({
      overall: makeOverall(95),
      categories: [makeCategory("cash_flow", 90), makeCategory("risk", 90), makeCategory("appreciation", 90)],
    });
    const applied = [
      { key: "location", status: "applied" as const },
      { key: "maxPrice", status: "applied" as const },
      { key: "bedrooms", status: "applied" as const },
    ];
    const reasons = buildMatchReasons(
      report,
      baseCriteria({ location: { detroit: true }, maxPrice: 200000, bedrooms: 3 }),
      ["cash_flow", "risk", "appreciation"],
      applied,
    );
    expect(reasons.length).toBeLessThanOrEqual(3);
  });

  it("returns zero reasons for a property with no matched criteria, no strong categories, and no strong overall score", () => {
    const report = makeReport({ overall: makeOverall(20) });
    const reasons = buildMatchReasons(report, baseCriteria(), [], []);
    expect(reasons).toEqual([]);
  });

  it("deduplicates identical reason text", () => {
    const report = makeReport({ overall: makeOverall(50) });
    const applied = [
      { key: "minMonthlyCashFlow", status: "applied" as const },
      { key: "positiveCashFlow", status: "applied" as const }, // not a HARD_FILTER_KEYS member, ignored by the hard-filter pass
    ];
    const reasons = buildMatchReasons(report, baseCriteria({ minMonthlyCashFlow: 200 }), [], applied);
    const texts = reasons.map((r) => r.text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("never fabricates a reason for the section8 criterion (not in HARD_FILTER_KEYS, no reason text mapping)", () => {
    const report = makeReport({ overall: makeOverall(50) });
    const applied = [{ key: "section8Verification", status: "applied" as const }];
    const reasons = buildMatchReasons(report, baseCriteria({ section8: true }), [], applied);
    expect(reasons.find((r) => r.text.toLowerCase().includes("section 8"))).toBeUndefined();
  });
});
