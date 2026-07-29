import { describe, it, expect } from "vitest";
import { STRATEGY_DEFINITIONS, applyStrategy } from "@/lib/investor-search/strategies";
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
