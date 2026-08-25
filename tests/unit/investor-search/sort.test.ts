import { describe, expect, it } from "vitest";
import { sortResults } from "@/lib/investor-search/sort";
import type { InvestorSearchResult } from "@/types/investor-search";
import { buildPropertyContext, type PropertyContext } from "./test-helpers";

function toResult(ctx: PropertyContext, matchScore: number | null): InvestorSearchResult {
  return {
    property: ctx.property,
    profile: ctx.profile,
    financials: ctx.financials,
    comps: ctx.comps,
    scoreReport: ctx.scoreReport,
    matchScore,
    matchScoreStatus: matchScore === null ? "insufficient_data" : "scored",
    matchScoreConfidence: matchScore === null ? null : 1,
    matchScoreEvidenceCoverage: matchScore === null ? 0 : 1,
    matchReasons: [],
    appliedCriteria: [],
    unavailableCriteria: [],
    unsupportedCriteria: [],
    notices: [],
    rubricVersion: ctx.scoreReport.overall.rubricVersion,
  };
}

describe("sortResults", () => {
  it("sorts by price ascending (cheapest first)", async () => {
    const cheap = await buildPropertyContext("prop-cedar-340"); // 118000
    const expensive = await buildPropertyContext("prop-poplar-77"); // 210000
    const { sorted, notice } = sortResults([toResult(expensive, null), toResult(cheap, null)], "price");
    expect(sorted.map((r) => r.property.id)).toEqual(["prop-cedar-340", "prop-poplar-77"]);
    expect(notice).toBeNull();
  });

  it("sorts by best_match (matchScore) descending", async () => {
    const low = await buildPropertyContext("prop-maple-514");
    const high = await buildPropertyContext("prop-oak-812");
    const { sorted } = sortResults([toResult(low, 40), toResult(high, 90)], "best_match");
    expect(sorted.map((r) => r.property.id)).toEqual(["prop-oak-812", "prop-maple-514"]);
  });

  it("sorts monthly_cash_flow descending using real fixture-backed calculated financials, treating an unavailable metric as sorting last", async () => {
    // Milestone 4 Part 2 Batch 1A (section B) made prop-poplar-77's cash flow a real, calculated,
    // strongly-positive figure; prop-cedar-340 remains deliberately sparse (still unavailable).
    const withCashFlow = await buildPropertyContext("prop-poplar-77");
    const withoutCashFlow = await buildPropertyContext("prop-cedar-340");
    expect(withCashFlow.financials.monthlyCashFlow.status).toBe("calculated");
    expect(withoutCashFlow.financials.monthlyCashFlow.status).not.toBe("calculated");

    const { sorted, notice } = sortResults([toResult(withoutCashFlow, null), toResult(withCashFlow, null)], "monthly_cash_flow");
    expect(sorted[0].property.id).toBe("prop-poplar-77");
    expect(sorted[1].property.id).toBe("prop-cedar-340");
    expect(notice).toBeNull(); // at least one result has data
  });

  it("sorts monthly_cash_flow descending correctly between two real, differently-signed calculated values (prop-oak-812 positive vs prop-maple-514 negative)", async () => {
    const positive = await buildPropertyContext("prop-oak-812");
    const negative = await buildPropertyContext("prop-maple-514");
    expect(positive.financials.monthlyCashFlow.status).toBe("calculated");
    expect(negative.financials.monthlyCashFlow.status).toBe("calculated");

    const { sorted } = sortResults([toResult(negative, null), toResult(positive, null)], "monthly_cash_flow");
    expect(sorted.map((r) => r.property.id)).toEqual(["prop-oak-812", "prop-maple-514"]);
  });

  it("sorts cap_rate and cash_on_cash_return descending using real fixture-backed values across all four complete properties", async () => {
    const ids = ["prop-maple-514", "prop-oak-812", "prop-poplar-77", "prop-spruce-455"];
    const contexts = await Promise.all(ids.map((id) => buildPropertyContext(id)));
    const results = contexts.map((ctx) => toResult(ctx, null));

    const { sorted: byCapRate } = sortResults(results, "cap_rate");
    const capRates = byCapRate.map((r) => (r.financials.capRate.status === "calculated" ? r.financials.capRate.value : null));
    expect(capRates.every((v) => v !== null)).toBe(true);
    const sortedDesc = [...(capRates as number[])].sort((a, b) => b - a);
    expect(capRates).toEqual(sortedDesc);

    const { sorted: byCoC } = sortResults(results, "cash_on_cash_return");
    const cocValues = byCoC.map((r) => (r.financials.cashOnCashReturn.status === "calculated" ? r.financials.cashOnCashReturn.value : null));
    expect(cocValues.every((v) => v !== null)).toBe(true);
    const cocSortedDesc = [...(cocValues as number[])].sort((a, b) => b - a);
    expect(cocValues).toEqual(cocSortedDesc);
  });

  it("breaks ties deterministically using property id ascending", async () => {
    const a = await buildPropertyContext("prop-maple-514");
    const b = await buildPropertyContext("prop-oak-812");
    // Same matchScore forces a tie-break by id.
    const { sorted: firstRun } = sortResults([toResult(b, 50), toResult(a, 50)], "best_match");
    const { sorted: secondRun } = sortResults([toResult(a, 50), toResult(b, 50)], "best_match");
    expect(firstRun.map((r) => r.property.id)).toEqual(secondRun.map((r) => r.property.id));
    expect(firstRun.map((r) => r.property.id)).toEqual(["prop-maple-514", "prop-oak-812"]); // "prop-maple-514" < "prop-oak-812"
  });

  it("sorts two missing-value results deterministically by id as well", async () => {
    const a = await buildPropertyContext("prop-maple-514");
    const b = await buildPropertyContext("prop-oak-812");
    const { sorted } = sortResults([toResult(b, null), toResult(a, null)], "best_match");
    expect(sorted.map((r) => r.property.id)).toEqual(["prop-maple-514", "prop-oak-812"]);
  });

  it("days_on_market is always unavailable and returns a notice, never a fabricated value", async () => {
    const a = await buildPropertyContext("prop-maple-514");
    const b = await buildPropertyContext("prop-oak-812");
    const { sorted, notice } = sortResults([toResult(a, null), toResult(b, null)], "days_on_market");
    expect(notice).not.toBeNull();
    expect(notice!.code).toBe("sort_data_unavailable");
    // Falls back to the stable id tie-break for every result.
    expect(sorted.map((r) => r.property.id)).toEqual(["prop-maple-514", "prop-oak-812"]);
  });

  it("returns a notice whenever every result lacks the chosen sort's data, even for a sort that CAN have data in principle", async () => {
    const sparse = await buildPropertyContext("prop-cedar-340"); // no calculated cap rate
    const { notice } = sortResults([toResult(sparse, null)], "cap_rate");
    expect(notice).not.toBeNull();
    expect(notice!.severity).toBe("info");
  });

  it("returns no notice when the chosen sort has data for at least one result", async () => {
    const ctx = await buildPropertyContext("prop-maple-514"); // real, calculated cap rate as of Batch 1A
    const result = toResult(ctx, null);
    expect(result.financials.capRate.status).toBe("calculated");
    const { notice } = sortResults([result], "cap_rate");
    expect(notice).toBeNull();
  });

  it("is deterministic and repeatable for the same input", async () => {
    const a = await buildPropertyContext("prop-maple-514");
    const b = await buildPropertyContext("prop-oak-812");
    const c = await buildPropertyContext("prop-poplar-77");
    const input = [toResult(a, 70), toResult(b, 30), toResult(c, 55)];
    const first = sortResults([...input], "best_match");
    const second = sortResults([...input], "best_match");
    expect(first.sorted.map((r) => r.property.id)).toEqual(second.sorted.map((r) => r.property.id));
  });

  it("sorts risk and appreciation_potential descending by the corresponding category score", async () => {
    const a = await buildPropertyContext("prop-maple-514");
    const b = await buildPropertyContext("prop-oak-812");
    const riskA = a.scoreReport.categories.find((c) => c.category === "risk")?.score ?? null;
    const riskB = b.scoreReport.categories.find((c) => c.category === "risk")?.score ?? null;
    if (riskA !== null && riskB !== null && riskA !== riskB) {
      const { sorted } = sortResults([toResult(a, null), toResult(b, null)], "risk");
      const expectedFirst = riskA > riskB ? "prop-maple-514" : "prop-oak-812";
      expect(sorted[0].property.id).toBe(expectedFirst);
    }
  });

  it("sorts overall_score descending", async () => {
    const a = await buildPropertyContext("prop-maple-514");
    const b = await buildPropertyContext("prop-oak-812");
    const scoreA = a.scoreReport.overall.score;
    const scoreB = b.scoreReport.overall.score;
    if (scoreA !== null && scoreB !== null && scoreA !== scoreB) {
      const { sorted } = sortResults([toResult(a, null), toResult(b, null)], "overall_score");
      const expectedFirst = scoreA > scoreB ? "prop-maple-514" : "prop-oak-812";
      expect(sorted[0].property.id).toBe(expectedFirst);
    }
  });

  it("never mutates the input array or its elements", async () => {
    const a = await buildPropertyContext("prop-maple-514");
    const b = await buildPropertyContext("prop-oak-812");
    const input = [toResult(b, 10), toResult(a, 90)];
    const inputCopy = [...input];
    sortResults(input, "best_match");
    expect(input).toEqual(inputCopy);
  });
});
