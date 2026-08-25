import { describe, it, expect, vi } from "vitest";
import { parseInvestorSearchQuery } from "@/lib/investor-search/parser";

describe("parseInvestorSearchQuery — spec examples (WEBSITE_SPEC.md section 9)", () => {
  it('1. "Find Section 8 properties in Detroit with positive cash flow."', () => {
    const c = parseInvestorSearchQuery("Find Section 8 properties in Detroit with positive cash flow.");
    expect(c.section8).toBe(true);
    expect(c.location?.detroit).toBe(true);
    expect(c.positiveCashFlow).toBe(true);
    expect(c.minMonthlyCashFlow).toBeUndefined(); // no exact amount stated
  });

  it('2. "Find beginner-friendly rental properties under $150,000."', () => {
    const c = parseInvestorSearchQuery("Find beginner-friendly rental properties under $150,000.");
    expect(c.beginnerFriendly).toBe(true);
    expect(c.maxPrice).toBe(150000);
  });

  it('3. "Find a four-unit property with at least 50% occupancy."', () => {
    const c = parseInvestorSearchQuery("Find a four-unit property with at least 50% occupancy.");
    expect(c.unitCount).toBe(4);
    // The 50% figure is preserved for disclosure but is NOT a usable filter
    // — no property has a numeric occupancy rate fact in Milestone 4.
    expect(c.minOccupancyPercent).toBe(50);
    expect(c.occupancy).toBeUndefined();
  });

  it('4. "Find tenant-occupied homes with strong cash-on-cash returns."', () => {
    const c = parseInvestorSearchQuery("Find tenant-occupied homes with strong cash-on-cash returns.");
    expect(c.occupancy).toBe("occupied");
    // "strong" is vague — never an invented percentage threshold.
    expect(c.minCashOnCashReturnPercent).toBeUndefined();
    expect(c.positiveCashFlow).toBe(true); // vague CoC emphasis maps to the cash_flow ranking preference
  });
});

describe("parseInvestorSearchQuery — every supported field", () => {
  it("location: Detroit", () => {
    expect(parseInvestorSearchQuery("properties in Detroit").location).toEqual({
      detroit: true,
      city: "Detroit",
      state: "MI",
    });
  });

  it("max price with comma formatting", () => {
    expect(parseInvestorSearchQuery("under $150,000").maxPrice).toBe(150000);
  });

  it("max price with k suffix", () => {
    expect(parseInvestorSearchQuery("below $150k").maxPrice).toBe(150000);
  });

  it("min price", () => {
    expect(parseInvestorSearchQuery("over $100,000").minPrice).toBe(100000);
    expect(parseInvestorSearchQuery("at least $100,000").minPrice).toBe(100000);
  });

  it("bedrooms — digit and word forms", () => {
    expect(parseInvestorSearchQuery("3 bedroom").bedrooms).toBe(3);
    expect(parseInvestorSearchQuery("3-bedroom").bedrooms).toBe(3);
    expect(parseInvestorSearchQuery("3 beds").bedrooms).toBe(3);
    expect(parseInvestorSearchQuery("3br").bedrooms).toBe(3);
    expect(parseInvestorSearchQuery("three bedroom").bedrooms).toBe(3);
  });

  it("bathrooms — including fractional", () => {
    expect(parseInvestorSearchQuery("2 bath").bathrooms).toBe(2);
    expect(parseInvestorSearchQuery("1.5 bathrooms").bathrooms).toBe(1.5);
    expect(parseInvestorSearchQuery("2ba").bathrooms).toBe(2);
  });

  it("property type", () => {
    expect(parseInvestorSearchQuery("single-family home").propertyType).toBe("single_family");
    expect(parseInvestorSearchQuery("condo").propertyType).toBe("condo");
    expect(parseInvestorSearchQuery("townhouse").propertyType).toBe("townhouse");
    expect(parseInvestorSearchQuery("duplex").propertyType).toBe("duplex");
    expect(parseInvestorSearchQuery("triplex").propertyType).toBe("triplex");
    expect(parseInvestorSearchQuery("fourplex").propertyType).toBe("fourplex");
  });

  it("unit count — explicit wording and word numbers", () => {
    expect(parseInvestorSearchQuery("4-unit property").unitCount).toBe(4);
    expect(parseInvestorSearchQuery("four-unit property").unitCount).toBe(4);
    expect(parseInvestorSearchQuery("2 units").unitCount).toBe(2);
  });

  it("unit count implied by property type (legitimate direct mapping, not invention)", () => {
    expect(parseInvestorSearchQuery("duplex").unitCount).toBe(2);
    expect(parseInvestorSearchQuery("triplex").unitCount).toBe(3);
    expect(parseInvestorSearchQuery("fourplex").unitCount).toBe(4);
  });

  it("explicit unit count wins over property-type-implied count", () => {
    // Contrived but proves precedence deterministically.
    expect(parseInvestorSearchQuery("3-unit duplex").unitCount).toBe(3);
  });

  it("tenant occupied", () => {
    expect(parseInvestorSearchQuery("tenant occupied homes").occupancy).toBe("occupied");
    expect(parseInvestorSearchQuery("tenant-occupied homes").occupancy).toBe("occupied");
    expect(parseInvestorSearchQuery("occupied property").occupancy).toBe("occupied");
  });

  it("vacant", () => {
    expect(parseInvestorSearchQuery("vacant property").occupancy).toBe("vacant");
  });

  it("positive monthly cash flow (vague)", () => {
    expect(parseInvestorSearchQuery("positive monthly cash flow").positiveCashFlow).toBe(true);
    expect(parseInvestorSearchQuery("positive monthly cash flow").minMonthlyCashFlow).toBeUndefined();
  });

  it("exact minimum monthly cash flow", () => {
    expect(parseInvestorSearchQuery("at least $500 monthly cash flow").minMonthlyCashFlow).toBe(500);
    expect(parseInvestorSearchQuery("cash flow of at least $500").minMonthlyCashFlow).toBe(500);
    expect(parseInvestorSearchQuery("$500 in cash flow").minMonthlyCashFlow).toBe(500);
  });

  it("exact minimum cap rate", () => {
    expect(parseInvestorSearchQuery("cap rate of at least 8%").minCapRatePercent).toBe(8);
    expect(parseInvestorSearchQuery("at least 8% cap rate").minCapRatePercent).toBe(8);
    expect(parseInvestorSearchQuery("8 percent cap rate").minCapRatePercent).toBe(8);
  });

  it("exact minimum cash-on-cash return", () => {
    expect(parseInvestorSearchQuery("cash-on-cash return of at least 10%").minCashOnCashReturnPercent).toBe(10);
    expect(parseInvestorSearchQuery("at least 10% cash on cash").minCashOnCashReturnPercent).toBe(10);
    expect(parseInvestorSearchQuery("10% coc return").minCashOnCashReturnPercent).toBe(10);
  });

  it("lower risk", () => {
    expect(parseInvestorSearchQuery("lower risk properties").lowerRisk).toBe(true);
    expect(parseInvestorSearchQuery("low risk properties").lowerRisk).toBe(true);
    expect(parseInvestorSearchQuery("safer properties").lowerRisk).toBe(true);
  });

  it("appreciation focus", () => {
    expect(parseInvestorSearchQuery("appreciation potential").appreciationFocus).toBe(true);
    expect(parseInvestorSearchQuery("appreciating neighborhood").appreciationFocus).toBe(true);
  });

  it("fix-and-flip focus", () => {
    expect(parseInvestorSearchQuery("fix and flip candidates").fixAndFlipFocus).toBe(true);
    expect(parseInvestorSearchQuery("fix-and-flip candidates").fixAndFlipFocus).toBe(true);
    expect(parseInvestorSearchQuery("flip potential").fixAndFlipFocus).toBe(true);
  });

  it("beginner-friendly", () => {
    expect(parseInvestorSearchQuery("beginner friendly").beginnerFriendly).toBe(true);
    expect(parseInvestorSearchQuery("beginner-friendly").beginnerFriendly).toBe(true);
    expect(parseInvestorSearchQuery("first-time investor").beginnerFriendly).toBe(true);
    expect(parseInvestorSearchQuery("new investor").beginnerFriendly).toBe(true);
  });

  it("multifamily", () => {
    expect(parseInvestorSearchQuery("multifamily property").multifamily).toBe(true);
    expect(parseInvestorSearchQuery("multi-family property").multifamily).toBe(true);
  });

  it("long-term rental", () => {
    expect(parseInvestorSearchQuery("long-term rental").longTermRental).toBe(true);
    expect(parseInvestorSearchQuery("buy and hold").longTermRental).toBe(true);
  });

  it("Section 8 wording variants", () => {
    expect(parseInvestorSearchQuery("Section 8").section8).toBe(true);
    expect(parseInvestorSearchQuery("section8").section8).toBe(true);
    expect(parseInvestorSearchQuery("housing choice voucher").section8).toBe(true);
  });
});

describe("parseInvestorSearchQuery — cash-flow / price dollar-amount disambiguation (Batch 1A section A)", () => {
  it("1. \"At least $500 in monthly cash flow.\" — cash flow only, no price", () => {
    const c = parseInvestorSearchQuery("At least $500 in monthly cash flow.");
    expect(c.minMonthlyCashFlow).toBe(500);
    expect(c.minPrice).toBeUndefined();
    expect(c.maxPrice).toBeUndefined();
  });

  it("2. \"Properties under $150,000.\" — price only, no cash-flow threshold", () => {
    const c = parseInvestorSearchQuery("Properties under $150,000.");
    expect(c.maxPrice).toBe(150000);
    expect(c.minMonthlyCashFlow).toBeUndefined();
  });

  it("3. \"At least $100,000 purchase price.\" — price only, no cash-flow threshold", () => {
    const c = parseInvestorSearchQuery("At least $100,000 purchase price.");
    expect(c.minPrice).toBe(100000);
    expect(c.minMonthlyCashFlow).toBeUndefined();
  });

  it("4. \"At least $700 monthly cash flow under $175,000.\" — both, correctly split", () => {
    const c = parseInvestorSearchQuery("At least $700 monthly cash flow under $175,000.");
    expect(c.minMonthlyCashFlow).toBe(700);
    expect(c.maxPrice).toBe(175000);
  });

  it("5. \"At least an 8% cap rate.\" — percentage never affects price", () => {
    const c = parseInvestorSearchQuery("At least an 8% cap rate.");
    expect(c.minCapRatePercent).toBe(8);
    expect(c.minPrice).toBeUndefined();
    expect(c.maxPrice).toBeUndefined();
    expect(c.minMonthlyCashFlow).toBeUndefined();
  });

  it("6. Ambiguous dollar wording without price or cash-flow context — does not guess", () => {
    const c = parseInvestorSearchQuery("I have $180,000 saved up for this.");
    expect(c.minPrice).toBeUndefined();
    expect(c.maxPrice).toBeUndefined();
    expect(c.minMonthlyCashFlow).toBeUndefined();
    // Preserved for disclosure rather than silently dropped.
    expect(c.unrecognizedTerms.some((t) => t.includes("180,000"))).toBe(true);
  });

  it("a cash-on-cash percentage never affects price either", () => {
    const c = parseInvestorSearchQuery("At least a 10% cash-on-cash return.");
    expect(c.minCashOnCashReturnPercent).toBe(10);
    expect(c.minPrice).toBeUndefined();
    expect(c.maxPrice).toBeUndefined();
  });

  it("a bare price/budget noun with no directional trigger still resolves to maxPrice, without touching cash flow", () => {
    const c = parseInvestorSearchQuery("Budget of $150,000, positive cash flow.");
    expect(c.maxPrice).toBe(150000);
    expect(c.minMonthlyCashFlow).toBeUndefined();
    expect(c.positiveCashFlow).toBe(true);
  });

  it("does not let a price-noun fallback override an already-resolved directional price", () => {
    const c = parseInvestorSearchQuery("Under $150,000 purchase price.");
    expect(c.maxPrice).toBe(150000);
    expect(c.minPrice).toBeUndefined();
  });
});

describe("parseInvestorSearchQuery — uppercase/lowercase and format variations", () => {
  it("is fully case-insensitive", () => {
    const upper = parseInvestorSearchQuery("SECTION 8 PROPERTIES IN DETROIT UNDER $150,000");
    expect(upper.section8).toBe(true);
    expect(upper.location?.detroit).toBe(true);
    expect(upper.maxPrice).toBe(150000);
  });

  it("mixed case", () => {
    const mixed = parseInvestorSearchQuery("Fix-And-Flip properties in DeTroit");
    expect(mixed.fixAndFlipFocus).toBe(true);
    expect(mixed.location?.detroit).toBe(true);
  });

  it("currency without commas", () => {
    expect(parseInvestorSearchQuery("under $150000").maxPrice).toBe(150000);
  });

  it("percentage written as 'percent'", () => {
    expect(parseInvestorSearchQuery("cap rate of at least 8 percent").minCapRatePercent).toBe(8);
  });
});

describe("parseInvestorSearchQuery — conflicting criteria", () => {
  it("both occupied and vacant mentioned: neither is applied (ambiguous, not guessed)", () => {
    const c = parseInvestorSearchQuery("occupied or vacant property");
    expect(c.occupancy).toBeUndefined();
  });

  it("min price greater than max price: both preserved as parsed, not silently fixed", () => {
    const c = parseInvestorSearchQuery("over $300,000 and under $100,000");
    expect(c.minPrice).toBe(300000);
    expect(c.maxPrice).toBe(100000);
  });
});

describe("parseInvestorSearchQuery — unknown wording, empty, and malformed input", () => {
  it("preserves unrecognized terms rather than silently dropping them", () => {
    const c = parseInvestorSearchQuery("Find a property with a great backyard and a swimming pool");
    expect(c.unrecognizedTerms).toEqual(expect.arrayContaining(["backyard", "swimming", "pool"]));
  });

  it("empty search returns a valid, mostly-empty criteria object", () => {
    const c = parseInvestorSearchQuery("");
    expect(c.rawQuery).toBe("");
    expect(c.maxPrice).toBeUndefined();
    expect(c.unrecognizedTerms).toEqual([]);
  });

  it("whitespace-only search", () => {
    const c = parseInvestorSearchQuery("   ");
    expect(c.unrecognizedTerms).toEqual([]);
  });

  it("null and undefined never throw", () => {
    expect(() => parseInvestorSearchQuery(null)).not.toThrow();
    expect(() => parseInvestorSearchQuery(undefined)).not.toThrow();
    expect(parseInvestorSearchQuery(null).rawQuery).toBe("");
  });

  it("garbage/symbol-heavy input never throws", () => {
    expect(() => parseInvestorSearchQuery("!!!@@@###$$$%%%^^^&&&***((()))")).not.toThrow();
  });

  it("pathologically long input never throws and stays capped", () => {
    const long = "random gibberish word ".repeat(2000);
    const c = parseInvestorSearchQuery(long);
    expect(c.unrecognizedTerms.length).toBeLessThanOrEqual(10);
  });
});

describe("parseInvestorSearchQuery — determinism and repeatability", () => {
  it("the same query always produces the same result", () => {
    const query = "Find Section 8 properties in Detroit with positive cash flow under $150,000, 3 bedroom duplex.";
    const first = parseInvestorSearchQuery(query);
    const second = parseInvestorSearchQuery(query);
    expect(first).toEqual(second);
  });
});

describe("parseInvestorSearchQuery — no network / no AI dependency", () => {
  it("never touches fetch", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("fetch must never be called by the deterministic parser");
    });
    const original = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      parseInvestorSearchQuery("Find Section 8 properties in Detroit under $150,000");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = original;
    }
  });
});
