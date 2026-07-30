import { describe, it, expect } from "vitest";
import { STRATEGY_DEFINITIONS, applyStrategy, applyCriteriaOverrides } from "@/lib/investor-search/strategies";
import { parseInvestorSearchQuery } from "@/lib/investor-search/parser";
import type { InvestorSearchStrategy } from "@/types/investor-search";

const ALL_STRATEGIES: InvestorSearchStrategy[] = [
  "section_8",
  "long_term_rental",
  "tenant_occupied",
  "multifamily",
  "fix_and_flip",
  "appreciation",
  "lower_risk",
  "beginner_friendly",
];

describe("STRATEGY_DEFINITIONS", () => {
  it("defines all eight strategies", () => {
    for (const strategy of ALL_STRATEGIES) {
      expect(STRATEGY_DEFINITIONS[strategy]).toBeDefined();
      expect(STRATEGY_DEFINITIONS[strategy].strategy).toBe(strategy);
    }
  });

  it("section_8 has no emphasized category (deferred, not modeled)", () => {
    expect(STRATEGY_DEFINITIONS.section_8.emphasizedCategory).toBeNull();
    expect(STRATEGY_DEFINITIONS.section_8.criteria).toEqual({ section8: true });
  });

  it("every non-section_8 strategy has a documented emphasized category", () => {
    for (const strategy of ALL_STRATEGIES) {
      if (strategy === "section_8") continue;
      expect(STRATEGY_DEFINITIONS[strategy].emphasizedCategory).not.toBeNull();
    }
  });
});

describe("applyStrategy", () => {
  it("fills in the strategy's criteria when the written search didn't set them", () => {
    const parsed = parseInvestorSearchQuery("Detroit properties");
    const merged = applyStrategy(parsed, "fix_and_flip");
    expect(merged.fixAndFlipFocus).toBe(true);
    expect(merged.strategy).toBe("fix_and_flip");
    expect(merged.location?.detroit).toBe(true); // untouched
  });

  it("the written search always wins over the strategy for a field both would set", () => {
    // tenant_occupied strategy would set occupancy="occupied"; explicit "vacant" wording must win.
    const parsed = parseInvestorSearchQuery("vacant property");
    const merged = applyStrategy(parsed, "tenant_occupied");
    expect(merged.occupancy).toBe("vacant");
  });

  it("returns the criteria unchanged (new object) when no strategy is selected", () => {
    const parsed = parseInvestorSearchQuery("Detroit");
    const merged = applyStrategy(parsed, undefined);
    expect(merged).toEqual(parsed);
    expect(merged).not.toBe(parsed);
  });

  it("does not mutate the original parsed criteria object", () => {
    const parsed = parseInvestorSearchQuery("Detroit");
    const before = { ...parsed };
    applyStrategy(parsed, "lower_risk");
    expect(parsed).toEqual(before);
  });

  it("multifamily strategy sets both multifamily and multifamilyOnly", () => {
    const merged = applyStrategy(parseInvestorSearchQuery(""), "multifamily");
    expect(merged.multifamily).toBe(true);
    expect(merged.multifamilyOnly).toBe(true);
  });

  it("section_8 strategy preserves intent without inventing any other filter", () => {
    const merged = applyStrategy(parseInvestorSearchQuery(""), "section_8");
    expect(merged.section8).toBe(true);
    expect(merged.minInvestorScore).toBeUndefined();
    expect(merged.lowerRisk).toBeUndefined();
  });
});

describe("applyCriteriaOverrides (Milestone 4 Part 2 Batch 2)", () => {
  it("strategy fills gaps but does not override written criteria (baseline, re-proven with the full pipeline)", () => {
    const parsed = parseInvestorSearchQuery("vacant property");
    const withStrategy = applyStrategy(parsed, "tenant_occupied");
    const final = applyCriteriaOverrides(withStrategy, undefined);
    expect(final.occupancy).toBe("vacant"); // written query still wins when no override touches this field
  });

  it("explicit filter controls override matching written-query criteria", () => {
    const parsed = parseInvestorSearchQuery("under $150,000");
    expect(parsed.maxPrice).toBe(150000);
    const final = applyCriteriaOverrides(applyStrategy(parsed, undefined), { maxPrice: 200000 });
    expect(final.maxPrice).toBe(200000);
  });

  it("explicit filters override matching strategy criteria", () => {
    const withStrategy = applyStrategy(parseInvestorSearchQuery(""), "tenant_occupied");
    expect(withStrategy.occupancy).toBe("occupied");
    const final = applyCriteriaOverrides(withStrategy, { occupancy: "vacant" });
    expect(final.occupancy).toBe("vacant");
  });

  it("unset filters do not remove existing criteria", () => {
    const withStrategy = applyStrategy(parseInvestorSearchQuery("Detroit under $150,000"), "beginner_friendly");
    const final = applyCriteriaOverrides(withStrategy, { minPrice: undefined, bedrooms: undefined });
    expect(final.maxPrice).toBe(150000);
    expect(final.location?.detroit).toBe(true);
    expect(final.beginnerFriendly).toBe(true);
  });

  it("unrelated criteria remain unchanged when only one field is overridden", () => {
    const withStrategy = applyStrategy(parseInvestorSearchQuery("Detroit"), "lower_risk");
    const final = applyCriteriaOverrides(withStrategy, { minMonthlyCashFlow: 500 });
    expect(final.minMonthlyCashFlow).toBe(500);
    expect(final.location?.detroit).toBe(true); // untouched
    expect(final.lowerRisk).toBe(true); // untouched
    expect(final.strategy).toBe("lower_risk"); // untouched
  });

  it("preserves rawQuery and unrecognizedTerms exactly, even if a caller tries to override them", () => {
    const parsed = parseInvestorSearchQuery("Detroit rentals under $150,000");
    const withStrategy = applyStrategy(parsed, undefined);
    const final = applyCriteriaOverrides(withStrategy, {
      rawQuery: "SHOULD NOT WIN",
      unrecognizedTerms: ["SHOULD", "NOT", "WIN"],
      maxPrice: 999,
    } as never);
    expect(final.rawQuery).toBe("Detroit rentals under $150,000");
    expect(final.unrecognizedTerms).toEqual(parsed.unrecognizedTerms);
    expect(final.maxPrice).toBe(999); // the legitimate override still applies
  });

  it("applies multiple overrides simultaneously without interfering with each other", () => {
    const withStrategy = applyStrategy(parseInvestorSearchQuery(""), undefined);
    const final = applyCriteriaOverrides(withStrategy, {
      minPrice: 100000,
      maxPrice: 250000,
      bedrooms: 3,
      propertyType: "duplex",
      minInvestorScore: 60,
    });
    expect(final).toMatchObject({
      minPrice: 100000,
      maxPrice: 250000,
      bedrooms: 3,
      propertyType: "duplex",
      minInvestorScore: 60,
    });
  });

  it("returns a new object and never mutates its input", () => {
    const withStrategy = applyStrategy(parseInvestorSearchQuery("Detroit"), undefined);
    const before = { ...withStrategy };
    const final = applyCriteriaOverrides(withStrategy, { minPrice: 50000 });
    expect(withStrategy).toEqual(before);
    expect(final).not.toBe(withStrategy);
  });

  it("returns criteria unchanged (new object) when overrides is undefined", () => {
    const withStrategy = applyStrategy(parseInvestorSearchQuery("Detroit"), "appreciation");
    const final = applyCriteriaOverrides(withStrategy, undefined);
    expect(final).toEqual(withStrategy);
    expect(final).not.toBe(withStrategy);
  });
});
