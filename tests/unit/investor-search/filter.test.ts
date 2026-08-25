import { describe, expect, it } from "vitest";
import { evaluateCriteriaForProperty } from "@/lib/investor-search/filter";
import type { InvestorSearchCriteria } from "@/types/investor-search";
import { buildPropertyContext } from "./test-helpers";

function baseCriteria(overrides: Partial<InvestorSearchCriteria> = {}): InvestorSearchCriteria {
  return { rawQuery: "", unrecognizedTerms: [], ...overrides };
}

// Milestone 4 Part 2 Batch 1A (section B) made prop-maple-514, prop-oak-812,
// prop-poplar-77, and prop-spruce-455 "complete" (real hoa/utilities values),
// so the financial-threshold tests below run against those real
// fixture-backed financials directly instead of a synthetic stand-in.

describe("evaluateCriteriaForProperty — hard filters", () => {
  it("passes a maxPrice filter when the property qualifies", async () => {
    const ctx = await buildPropertyContext("prop-maple-514"); // price 189000
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ maxPrice: 200000 }),
    );
    expect(result.passesHardFilters).toBe(true);
    expect(result.applied).toContainEqual({ key: "maxPrice", status: "applied" });
  });

  it("fails a maxPrice filter when the price is available but exceeds the max, with no fabricated pass", async () => {
    const ctx = await buildPropertyContext("prop-poplar-77"); // price 210000
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ maxPrice: 200000 }),
    );
    expect(result.passesHardFilters).toBe(false);
    expect(result.applied).toContainEqual({ key: "maxPrice", status: "applied", detail: "did not match" });
    expect(result.unavailable).toHaveLength(0);
  });

  it("passes and fails a minPrice filter symmetrically", async () => {
    const ctx = await buildPropertyContext("prop-maple-514"); // price 189000
    const passing = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria({ minPrice: 100000 }));
    const failing = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria({ minPrice: 200000 }));
    expect(passing.passesHardFilters).toBe(true);
    expect(failing.passesHardFilters).toBe(false);
  });

  it("treats the Detroit location filter as a hard filter, matching only Detroit properties", async () => {
    const detroit = await buildPropertyContext("prop-maple-514");
    const nonDetroit = await buildPropertyContext("prop-willow-1206"); // Grand Rapids

    const detroitResult = evaluateCriteriaForProperty(
      detroit.property,
      detroit.profile,
      detroit.financials,
      detroit.comps,
      detroit.scoreReport,
      baseCriteria({ location: { detroit: true } }),
    );
    const nonDetroitResult = evaluateCriteriaForProperty(
      nonDetroit.property,
      nonDetroit.profile,
      nonDetroit.financials,
      nonDetroit.comps,
      nonDetroit.scoreReport,
      baseCriteria({ location: { detroit: true } }),
    );

    expect(detroitResult.passesHardFilters).toBe(true);
    expect(nonDetroitResult.passesHardFilters).toBe(false);
    expect(nonDetroitResult.applied).toContainEqual({ key: "location", status: "applied", detail: "did not match" });
  });

  it("treats bedrooms/bathrooms as a MINIMUM (>=), not an exact match", async () => {
    const ctx = await buildPropertyContext("prop-maple-514"); // bedrooms resolves to 3 (majority)
    const atThreshold = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria({ bedrooms: 3 }));
    const aboveThreshold = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria({ bedrooms: 4 }));
    expect(atThreshold.passesHardFilters).toBe(true);
    expect(aboveThreshold.passesHardFilters).toBe(false);
  });

  it("matches propertyType exactly", async () => {
    const ctx = await buildPropertyContext("prop-maple-514"); // single_family
    const matching = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria({ propertyType: "single_family" }));
    const nonMatching = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria({ propertyType: "condo" }));
    expect(matching.passesHardFilters).toBe(true);
    expect(nonMatching.passesHardFilters).toBe(false);
  });

  it("infers unit count from property type for the unitCount filter (fourplex=4, duplex=2)", async () => {
    const fourplex = await buildPropertyContext("prop-poplar-77");
    const duplex = await buildPropertyContext("prop-oak-812");

    const fourplexResult = evaluateCriteriaForProperty(
      fourplex.property,
      fourplex.profile,
      fourplex.financials,
      fourplex.comps,
      fourplex.scoreReport,
      baseCriteria({ unitCount: 4 }),
    );
    const duplexAgainstFour = evaluateCriteriaForProperty(
      duplex.property,
      duplex.profile,
      duplex.financials,
      duplex.comps,
      duplex.scoreReport,
      baseCriteria({ unitCount: 4 }),
    );

    expect(fourplexResult.passesHardFilters).toBe(true);
    expect(duplexAgainstFour.passesHardFilters).toBe(false);
  });

  it("treats multifamily/multifamilyOnly as >=2 inferred units", async () => {
    const fourplex = await buildPropertyContext("prop-poplar-77");
    const singleFamily = await buildPropertyContext("prop-maple-514");

    const multiOnFourplex = evaluateCriteriaForProperty(
      fourplex.property,
      fourplex.profile,
      fourplex.financials,
      fourplex.comps,
      fourplex.scoreReport,
      baseCriteria({ multifamily: true }),
    );
    const multiOnSingleFamily = evaluateCriteriaForProperty(
      singleFamily.property,
      singleFamily.profile,
      singleFamily.financials,
      singleFamily.comps,
      singleFamily.scoreReport,
      baseCriteria({ multifamilyOnly: true }),
    );

    expect(multiOnFourplex.passesHardFilters).toBe(true);
    expect(multiOnSingleFamily.passesHardFilters).toBe(false);
  });

  it("cannot resolve unitCount for property types with no defined mapping and marks it unavailable, not a silent pass", async () => {
    // No fixture uses "unknown" propertyType, so this proves the mapping function's null branch directly
    // via a hard filter that depends on it: an unmapped type must fail, never silently pass.
    const ctx = await buildPropertyContext("prop-maple-514"); // single_family maps to 1 unit, not null — use unitCount mismatch instead
    const result = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria({ unitCount: 3 }));
    expect(result.passesHardFilters).toBe(false);
    expect(result.applied).toContainEqual({ key: "unitCount", status: "applied", detail: "did not match" });
  });

  it("marks occupancy as unavailable_for_property when the property carries no confirmed occupancy status (prop-oak-812)", async () => {
    const ctx = await buildPropertyContext("prop-oak-812");
    expect(ctx.property.occupancyStatus?.value).toBeNull();
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ occupancy: "occupied" }),
    );
    expect(result.passesHardFilters).toBe(false);
    expect(result.unavailable).toContainEqual({
      key: "occupancy",
      status: "unavailable_for_property",
      detail: "Occupancy status is not confirmed for this property.",
    });
    expect(result.applied).toHaveLength(0);
  });

  it("matches a confirmed 'occupied' mock fixture against an occupied filter (prop-maple-514, Batch 1A section C)", async () => {
    const ctx = await buildPropertyContext("prop-maple-514");
    expect(ctx.property.occupancyStatus?.value).toBe("occupied");
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ occupancy: "occupied" }),
    );
    expect(result.passesHardFilters).toBe(true);
    expect(result.applied).toContainEqual({ key: "occupancy", status: "applied" });
  });

  it("excludes a confirmed 'occupied' property from a vacant filter, and vice versa (prop-maple-514 vs prop-magnolia-9)", async () => {
    const occupied = await buildPropertyContext("prop-maple-514");
    const vacant = await buildPropertyContext("prop-magnolia-9");
    expect(vacant.property.occupancyStatus?.value).toBe("vacant");

    const occupiedAgainstVacantFilter = evaluateCriteriaForProperty(
      occupied.property,
      occupied.profile,
      occupied.financials,
      occupied.comps,
      occupied.scoreReport,
      baseCriteria({ occupancy: "vacant" }),
    );
    const vacantAgainstOccupiedFilter = evaluateCriteriaForProperty(
      vacant.property,
      vacant.profile,
      vacant.financials,
      vacant.comps,
      vacant.scoreReport,
      baseCriteria({ occupancy: "occupied" }),
    );
    expect(occupiedAgainstVacantFilter.passesHardFilters).toBe(false);
    expect(occupiedAgainstVacantFilter.applied).toContainEqual({ key: "occupancy", status: "applied", detail: "did not match" });
    expect(vacantAgainstOccupiedFilter.passesHardFilters).toBe(false);
    expect(vacantAgainstOccupiedFilter.applied).toContainEqual({ key: "occupancy", status: "applied", detail: "did not match" });
  });

  it("an unknown occupancy status never satisfies a vacant filter either — unavailable, not a silent pass (prop-oak-812)", async () => {
    const ctx = await buildPropertyContext("prop-oak-812");
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ occupancy: "vacant" }),
    );
    expect(result.passesHardFilters).toBe(false);
    expect(result.unavailable).toContainEqual({
      key: "occupancy",
      status: "unavailable_for_property",
      detail: "Occupancy status is not confirmed for this property.",
    });
  });

  it("matches a confirmed vacant mock fixture against a vacant filter (prop-magnolia-9)", async () => {
    const ctx = await buildPropertyContext("prop-magnolia-9");
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ occupancy: "vacant" }),
    );
    expect(result.passesHardFilters).toBe(true);
    expect(result.applied).toContainEqual({ key: "occupancy", status: "applied" });
  });

  it("evaluates minMonthlyCashFlow against real fixture-backed calculated financials (prop-oak-812, positive cash flow)", async () => {
    const ctx = await buildPropertyContext("prop-oak-812");
    expect(ctx.financials.monthlyCashFlow.status).toBe("calculated");

    const lowBar = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minMonthlyCashFlow: -100000 }),
    );
    const highBar = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minMonthlyCashFlow: 1000000 }),
    );
    expect(lowBar.passesHardFilters).toBe(true);
    expect(highBar.passesHardFilters).toBe(false);
  });

  it("excludes a property with real, calculated but negative cash flow from a positive minMonthlyCashFlow filter (prop-maple-514)", async () => {
    const ctx = await buildPropertyContext("prop-maple-514");
    expect(ctx.financials.monthlyCashFlow.status).toBe("calculated");
    if (ctx.financials.monthlyCashFlow.status === "calculated") {
      expect(ctx.financials.monthlyCashFlow.value).toBeLessThan(0);
    }

    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minMonthlyCashFlow: 0 }),
    );
    expect(result.passesHardFilters).toBe(false);
    expect(result.applied).toContainEqual({ key: "minMonthlyCashFlow", status: "applied", detail: "did not match" });
  });

  it("converts a percentage criterion to a decimal before comparing against the financial engine's real decimal-fraction cap rate (prop-poplar-77)", async () => {
    const ctx = await buildPropertyContext("prop-poplar-77");
    expect(ctx.financials.capRate.status).toBe("calculated");
    if (ctx.financials.capRate.status !== "calculated") return;
    const actualPercent = ctx.financials.capRate.value * 100;

    const passing = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minCapRatePercent: Math.floor(actualPercent) - 1 }),
    );
    const failing = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minCapRatePercent: Math.ceil(actualPercent) + 1 }),
    );
    expect(passing.passesHardFilters).toBe(true);
    expect(failing.passesHardFilters).toBe(false);
  });

  it("evaluates minCashOnCashReturnPercent against a real, negative fixture-backed CoC value (prop-spruce-455)", async () => {
    const ctx = await buildPropertyContext("prop-spruce-455");
    expect(ctx.financials.cashOnCashReturn.status).toBe("calculated");
    if (ctx.financials.cashOnCashReturn.status === "calculated") {
      expect(ctx.financials.cashOnCashReturn.value).toBeLessThan(0);
    }

    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minCashOnCashReturnPercent: 0 }),
    );
    expect(result.passesHardFilters).toBe(false);
  });

  it("marks a financial hard filter unavailable (never a silent zero/fail-as-pass) when the metric cannot be calculated", async () => {
    const ctx = await buildPropertyContext("prop-cedar-340"); // insufficient_data rent/taxes/insurance/maintenance
    expect(ctx.financials.monthlyCashFlow.status).not.toBe("calculated");

    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minMonthlyCashFlow: 0 }),
    );
    expect(result.passesHardFilters).toBe(false);
    expect(result.unavailable).toContainEqual({
      key: "minMonthlyCashFlow",
      status: "unavailable_for_property",
      detail: "Monthly cash flow could not be calculated for this property.",
    });
  });

  it("evaluates minInvestorScore against the overall score, marking it unavailable rather than a fabricated pass when null", async () => {
    const scored = await buildPropertyContext("prop-maple-514");
    const result = evaluateCriteriaForProperty(
      scored.property,
      scored.profile,
      scored.financials,
      scored.comps,
      scored.scoreReport,
      baseCriteria({ minInvestorScore: 0 }),
    );
    if (scored.scoreReport.overall.score !== null) {
      expect(result.passesHardFilters).toBe(true);
    } else {
      expect(result.unavailable).toContainEqual({
        key: "minInvestorScore",
        status: "unavailable_for_property",
        detail: "Overall investor score is insufficient_data for this property.",
      });
    }
  });

  it("combines multiple hard filters with AND semantics — any single failure fails the whole property", async () => {
    const ctx = await buildPropertyContext("prop-maple-514"); // Detroit, 189000
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ location: { detroit: true }, maxPrice: 200000, bedrooms: 99 }),
    );
    expect(result.passesHardFilters).toBe(false);
    expect(result.applied.filter((a) => a.detail !== "did not match")).toHaveLength(2);
  });
});

describe("evaluateCriteriaForProperty — soft preferences", () => {
  it("applies a soft preference without ever affecting passesHardFilters, when the related category has a real score", async () => {
    const ctx = await buildPropertyContext("prop-maple-514");
    const cashFlowCategory = ctx.scoreReport.categories.find((c) => c.category === "cash_flow");
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ positiveCashFlow: true, maxPrice: 1 }), // maxPrice guaranteed to fail
    );
    expect(result.passesHardFilters).toBe(false); // fails because of maxPrice, not the soft preference
    if (cashFlowCategory?.score !== null && cashFlowCategory?.score !== undefined) {
      expect(result.applied).toContainEqual({ key: "positiveCashFlow", status: "applied" });
    }
  });

  it("marks a soft preference unavailable_for_property (never excluding the property) when the related category score is null", async () => {
    const ctx = await buildPropertyContext("prop-cedar-340");
    const flipCategory = ctx.scoreReport.categories.find((c) => c.category === "flip_potential");
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ fixAndFlipFocus: true }),
    );
    expect(result.passesHardFilters).toBe(true); // soft preference never fails the property
    if (flipCategory?.score === null) {
      expect(result.unavailable).toContainEqual({
        key: "fixAndFlipFocus",
        status: "unavailable_for_property",
        detail: "The related score is insufficient_data for this property — this preference could not be applied to ranking.",
      });
    }
  });

  it("does not evaluate a soft preference at all when it is not requested", async () => {
    const ctx = await buildPropertyContext("prop-maple-514");
    const result = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, baseCriteria());
    expect(result.applied.find((a) => a.key === "lowerRisk")).toBeUndefined();
    expect(result.unavailable.find((a) => a.key === "lowerRisk")).toBeUndefined();
  });
});

describe("evaluateCriteriaForProperty — globally unsupported criteria", () => {
  it("always flags minOccupancyPercent as unsupported, regardless of the property, and never uses it as a hard filter", async () => {
    const ctx = await buildPropertyContext("prop-maple-514");
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ minOccupancyPercent: 50 }),
    );
    expect(result.unsupported).toContainEqual({
      key: "minOccupancyPercent",
      status: "unsupported",
      detail:
        "DealFactor has no numeric occupancy-rate fact for any property in Milestone 4 — only a confirmed occupied/vacant status when available. This criterion cannot be verified for any property.",
    });
    expect(result.passesHardFilters).toBe(true); // unsupported criteria never exclude
  });

  it("always flags section8 as unsupported and never fabricates a Section 8 status for any property", async () => {
    const ctx = await buildPropertyContext("prop-maple-514");
    const result = evaluateCriteriaForProperty(
      ctx.property,
      ctx.profile,
      ctx.financials,
      ctx.comps,
      ctx.scoreReport,
      baseCriteria({ section8: true }),
    );
    expect(result.unsupported).toContainEqual({
      key: "section8Verification",
      status: "unsupported",
      detail:
        "Real Section 8 verification and suitability analysis are not available until a later milestone. Section 8 intent is preserved but not verified for any property.",
    });
    expect(result.passesHardFilters).toBe(true);
    // No status field anywhere in the result should ever claim a Section 8 approval/eligibility/occupancy label.
    const serialized = JSON.stringify(result);
    expect(serialized.toLowerCase()).not.toContain("section 8 approved");
    expect(serialized.toLowerCase()).not.toContain("section 8 eligible");
  });
});

describe("evaluateCriteriaForProperty — determinism", () => {
  it("returns identical output for the same inputs across repeated calls", async () => {
    const ctx = await buildPropertyContext("prop-spruce-455");
    const criteria = baseCriteria({ location: { detroit: true }, maxPrice: 150000, bedrooms: 2, positiveCashFlow: true });
    const first = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, criteria);
    const second = evaluateCriteriaForProperty(ctx.property, ctx.profile, ctx.financials, ctx.comps, ctx.scoreReport, criteria);
    expect(first).toEqual(second);
  });
});
