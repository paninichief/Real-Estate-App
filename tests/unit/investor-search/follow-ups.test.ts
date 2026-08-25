import { describe, expect, it } from "vitest";
import { generateFollowUps } from "@/lib/investor-search/follow-ups";
import type { InvestorSearchCriteria } from "@/types/investor-search";

function baseCriteria(overrides: Partial<InvestorSearchCriteria> = {}): InvestorSearchCriteria {
  return { rawQuery: "", unrecognizedTerms: [], ...overrides };
}

describe("generateFollowUps", () => {
  it("suggests all three topics (capped at 2) for a completely empty search", () => {
    const followUps = generateFollowUps(baseCriteria());
    expect(followUps.length).toBeLessThanOrEqual(2);
    expect(followUps.length).toBeGreaterThan(0);
    expect(followUps.map((f) => f.topic)).toEqual(["price", "location"]); // price and location come before goal, capped at 2
  });

  it("never returns more than 2 follow-ups", () => {
    const followUps = generateFollowUps(baseCriteria());
    expect(followUps.length).toBeLessThanOrEqual(2);
  });

  it("omits the price follow-up once a min or max price is set", () => {
    const followUps = generateFollowUps(baseCriteria({ maxPrice: 200000 }));
    expect(followUps.find((f) => f.topic === "price")).toBeUndefined();
  });

  it("omits the location follow-up once a location is set", () => {
    const followUps = generateFollowUps(baseCriteria({ location: { detroit: true } }));
    expect(followUps.find((f) => f.topic === "location")).toBeUndefined();
  });

  it("omits the goal follow-up once any goal signal is present (strategy, lowerRisk, appreciationFocus, fixAndFlipFocus, beginnerFriendly, positiveCashFlow, longTermRental)", () => {
    expect(generateFollowUps(baseCriteria({ strategy: "lower_risk" })).find((f) => f.topic === "goal")).toBeUndefined();
    expect(generateFollowUps(baseCriteria({ lowerRisk: true })).find((f) => f.topic === "goal")).toBeUndefined();
    expect(generateFollowUps(baseCriteria({ appreciationFocus: true })).find((f) => f.topic === "goal")).toBeUndefined();
    expect(generateFollowUps(baseCriteria({ fixAndFlipFocus: true })).find((f) => f.topic === "goal")).toBeUndefined();
    expect(generateFollowUps(baseCriteria({ beginnerFriendly: true })).find((f) => f.topic === "goal")).toBeUndefined();
    expect(generateFollowUps(baseCriteria({ positiveCashFlow: true })).find((f) => f.topic === "goal")).toBeUndefined();
    expect(generateFollowUps(baseCriteria({ longTermRental: true })).find((f) => f.topic === "goal")).toBeUndefined();
  });

  it("returns nothing for a search that already specifies more than one meaningful criterion (not 'very broad')", () => {
    const followUps = generateFollowUps(baseCriteria({ location: { detroit: true }, maxPrice: 200000, bedrooms: 3 }));
    expect(followUps).toEqual([]);
  });

  it("still returns follow-ups when exactly one meaningful criterion is set (at the broad-search boundary)", () => {
    const followUps = generateFollowUps(baseCriteria({ location: { detroit: true } }));
    expect(followUps.length).toBeGreaterThan(0);
    expect(followUps.find((f) => f.topic === "location")).toBeUndefined(); // location itself is already satisfied
  });

  it("ignores rawQuery and unrecognizedTerms when counting meaningful criteria", () => {
    const followUps = generateFollowUps({ rawQuery: "some long unrelated query text", unrecognizedTerms: ["some", "long", "unrelated", "query", "text"] });
    expect(followUps.length).toBeLessThanOrEqual(2);
    expect(followUps.length).toBeGreaterThan(0); // still treated as a broad/empty search
  });

  it("is deterministic for the same criteria", () => {
    const criteria = baseCriteria({ maxPrice: 150000 });
    expect(generateFollowUps(criteria)).toEqual(generateFollowUps(criteria));
  });

  it("never blocks or gates anything — it is purely advisory data, not a control flow decision", () => {
    // The function has no side effects and no way to prevent a search from running; this is a structural assertion, not a behavioral one.
    const result = generateFollowUps(baseCriteria());
    expect(Array.isArray(result)).toBe(true);
  });
});
