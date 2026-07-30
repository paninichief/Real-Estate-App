import { describe, it, expect } from "vitest";
import {
  parseSearchUrlState,
  buildSearchUrlParams,
  criteriaOverridesFromUrlState,
  resolveQuickViewPropertyId,
  DEFAULT_SEARCH_URL_STATE,
} from "@/components/investor-search/search-url-state";
import { EMPTY_FILTERS } from "@/components/investor-search/filter-values";

function params(query: string): URLSearchParams {
  return new URLSearchParams(query);
}

describe("parseSearchUrlState — valid values", () => {
  it("parses the written query", () => {
    expect(parseSearchUrlState(params("q=Detroit+rentals")).query).toBe("Detroit rentals");
  });

  it("parses a valid strategy", () => {
    expect(parseSearchUrlState(params("strategy=fix_and_flip")).strategy).toBe("fix_and_flip");
  });

  it("parses a valid sort", () => {
    expect(parseSearchUrlState(params("sort=cap_rate")).sort).toBe("cap_rate");
  });

  it("parses a valid view", () => {
    expect(parseSearchUrlState(params("view=list")).view).toBe("list");
  });

  it("parses structured filter values", () => {
    const state = parseSearchUrlState(
      params("minPrice=100000&maxPrice=250000&beds=3&baths=2&type=duplex&units=2&occupancy=occupied&minCashFlow=200&minCapRate=6&minCoc=8&minScore=60"),
    );
    expect(state.filters).toEqual({
      minPrice: "100000",
      maxPrice: "250000",
      bedrooms: "3",
      bathrooms: "2",
      propertyType: "duplex",
      unitCount: "2",
      occupancy: "occupied",
      minMonthlyCashFlow: "200",
      minCapRatePercent: "6",
      minCashOnCashReturnPercent: "8",
      minInvestorScore: "60",
    });
  });

  it("parses the Quick View property id", () => {
    expect(parseSearchUrlState(params("qv=prop-oak-812")).quickViewPropertyId).toBe("prop-oak-812");
  });

  it("returns the full default state for an empty query string", () => {
    expect(parseSearchUrlState(params(""))).toEqual(DEFAULT_SEARCH_URL_STATE);
  });
});

describe("parseSearchUrlState — invalid values safely fall back to defaults", () => {
  it("drops an unrecognized strategy", () => {
    expect(parseSearchUrlState(params("strategy=not_a_real_strategy")).strategy).toBeUndefined();
  });

  it("drops an unrecognized sort", () => {
    expect(parseSearchUrlState(params("sort=not_a_real_sort")).sort).toBe("best_match");
  });

  it("drops an unrecognized view", () => {
    expect(parseSearchUrlState(params("view=carousel")).view).toBe("grid"); // not one of grid/list/map/split
  });

  it("accepts the map and split view modes (Batch 4B)", () => {
    expect(parseSearchUrlState(params("view=map")).view).toBe("map");
    expect(parseSearchUrlState(params("view=split")).view).toBe("split");
  });

  it("drops an unrecognized property type", () => {
    expect(parseSearchUrlState(params("type=mansion")).filters.propertyType).toBe("");
  });

  it("drops an unrecognized occupancy value", () => {
    expect(parseSearchUrlState(params("occupancy=haunted")).filters.occupancy).toBe("");
  });

  it("drops non-numeric filter values", () => {
    const state = parseSearchUrlState(params("minPrice=abc&beds=not-a-number"));
    expect(state.filters.minPrice).toBe("");
    expect(state.filters.bedrooms).toBe("");
  });

  it("never lets an invalid value reach the actual search criteria", () => {
    const state = parseSearchUrlState(params("strategy=bogus&sort=bogus&minPrice=abc"));
    expect(state.strategy).toBeUndefined();
    expect(criteriaOverridesFromUrlState(state)).toEqual({});
  });

  it("does not throw on a garbage query string", () => {
    expect(() => parseSearchUrlState(params("%%%invalid%%%"))).not.toThrow();
  });
});

describe("buildSearchUrlParams", () => {
  it("omits every field left at its default", () => {
    expect(buildSearchUrlParams(DEFAULT_SEARCH_URL_STATE).toString()).toBe("");
  });

  it("includes only the fields that differ from the default", () => {
    const qs = buildSearchUrlParams({ ...DEFAULT_SEARCH_URL_STATE, query: "Detroit", sort: "price" }).toString();
    const parsed = new URLSearchParams(qs);
    expect(parsed.get("q")).toBe("Detroit");
    expect(parsed.get("sort")).toBe("price");
    expect(parsed.has("strategy")).toBe(false);
    expect(parsed.has("view")).toBe(false);
  });

  it("round-trips filter values", () => {
    const state = {
      ...DEFAULT_SEARCH_URL_STATE,
      filters: { ...EMPTY_FILTERS, maxPrice: "150000", propertyType: "condo" as const },
    };
    const roundTripped = parseSearchUrlState(buildSearchUrlParams(state));
    expect(roundTripped.filters.maxPrice).toBe("150000");
    expect(roundTripped.filters.propertyType).toBe("condo");
  });

  it("includes the Quick View property id only when set", () => {
    const withQv = buildSearchUrlParams({ ...DEFAULT_SEARCH_URL_STATE, quickViewPropertyId: "prop-oak-812" });
    expect(withQv.get("qv")).toBe("prop-oak-812");
    const withoutQv = buildSearchUrlParams(DEFAULT_SEARCH_URL_STATE);
    expect(withoutQv.has("qv")).toBe(false);
  });

  it("never includes a blank/whitespace-only query", () => {
    const qs = buildSearchUrlParams({ ...DEFAULT_SEARCH_URL_STATE, query: "   " }).toString();
    expect(new URLSearchParams(qs).has("q")).toBe(false);
  });
});

describe("criteriaOverridesFromUrlState", () => {
  it("produces the exact same overrides FilterPanel's own validated merge would", () => {
    const state = parseSearchUrlState(params("minPrice=100000&type=duplex"));
    expect(criteriaOverridesFromUrlState(state)).toEqual({ minPrice: 100000, propertyType: "duplex" });
  });

  it("returns an empty object for the default state", () => {
    expect(criteriaOverridesFromUrlState(DEFAULT_SEARCH_URL_STATE)).toEqual({});
  });
});

describe("resolveQuickViewPropertyId", () => {
  it("returns the id when it's present in the current result set", () => {
    expect(resolveQuickViewPropertyId("prop-oak-812", ["prop-oak-812", "prop-maple-514"])).toBe("prop-oak-812");
  });

  it("returns undefined when the id isn't in the current result set (stale/edited URL)", () => {
    expect(resolveQuickViewPropertyId("prop-does-not-exist", ["prop-oak-812"])).toBeUndefined();
  });

  it("returns undefined when no id is given", () => {
    expect(resolveQuickViewPropertyId(undefined, ["prop-oak-812"])).toBeUndefined();
  });
});
