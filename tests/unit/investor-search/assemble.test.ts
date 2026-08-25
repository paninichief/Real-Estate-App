import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchInvestorProperties } from "@/lib/investor-search/assemble";
import { computeMatchScore } from "@/lib/investor-search/match-score";
import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

const FORBIDDEN_SECTION8_PHRASES = ["approved", "eligible", "occupied", "recommended"];

/**
 * Checks that no result ever POSITIVELY claims a Section 8 status via its
 * match reasons or recommendation label — the only place DealFactor is
 * allowed to mention "Section 8 ... approved/eligible/occupied/recommended"
 * at all is the honest, negated deferral notice text itself ("no property is
 * labeled Section 8 approved..."), which this check deliberately does not
 * scan.
 */
function assertNoFabricatedSection8Claims(response: { results: Array<{ matchReasons: Array<{ text: string }>; scoreReport: { recommendation: string } }> }) {
  for (const result of response.results) {
    for (const reason of result.matchReasons) {
      const lower = reason.text.toLowerCase();
      for (const phrase of FORBIDDEN_SECTION8_PHRASES) {
        expect(lower.includes("section 8") && lower.includes(phrase)).toBe(false);
      }
    }
    const recommendation = result.scoreReport.recommendation.toLowerCase();
    expect(recommendation.includes("section 8")).toBe(false);
  }
}

describe("searchInvestorProperties — WEBSITE_SPEC.md section 10.4 mandated spec examples", () => {
  it('Example 1: "Find Section 8 properties in Detroit with positive cash flow." preserves Section 8 intent, defers verification, and still applies Detroit + cash-flow ranking', async () => {
    const response = await searchInvestorProperties({
      query: "Find Section 8 properties in Detroit with positive cash flow.",
      asOfDate: ASOF,
    });

    expect(response.criteria.section8).toBe(true);
    expect(response.criteria.location?.detroit).toBe(true);
    expect(response.criteria.positiveCashFlow).toBe(true);

    const section8Notice = response.notices.find((n) => n.code === "section8_verification_deferred");
    expect(section8Notice).toBeDefined();
    // Batch 2A section E: shortened copy — same code, same underlying deferred behavior.
    expect(section8Notice!.message).toContain("Section 8 verification");
    expect(section8Notice!.message).toContain("not available yet");
    expect(section8Notice!.message.toLowerCase()).toContain("no property is labeled section 8 approved");

    // Detroit filtering still applies — every returned result is actually in Detroit.
    for (const result of response.results) {
      expect(result.property.address.value?.city?.toLowerCase()).toBe("detroit");
      expect(result.unsupportedCriteria.find((u) => u.key === "section8Verification")).toBeDefined();
    }

    assertNoFabricatedSection8Claims(response);
  });

  it('Example 2: "Find beginner-friendly rental properties under $150,000." parses an exact price filter and a beginner-friendly ranking preference, never inventing a numeric beginner threshold', async () => {
    const response = await searchInvestorProperties({
      query: "Find beginner-friendly rental properties under $150,000.",
      asOfDate: ASOF,
    });

    expect(response.criteria.maxPrice).toBe(150000);
    expect(response.criteria.beginnerFriendly).toBe(true);

    for (const result of response.results) {
      expect(result.property.price.value).not.toBeNull();
      expect(result.property.price.value!).toBeLessThanOrEqual(150000);
    }
    expect(response.results.length).toBeGreaterThan(0);
  });

  it('Example 3: "Find a four-unit property with at least 50% occupancy." recognizes the exact 4-unit count but treats 50% occupancy as unsupported, never a provable hard filter', async () => {
    const response = await searchInvestorProperties({
      query: "Find a four-unit property with at least 50% occupancy.",
      asOfDate: ASOF,
    });

    expect(response.criteria.unitCount).toBe(4);
    expect(response.criteria.minOccupancyPercent).toBe(50);

    const occupancyNotice = response.notices.find((n) => n.code === "occupancy_percent_unsupported");
    expect(occupancyNotice).toBeDefined();
    expect(occupancyNotice!.message).toContain("50%");

    // The only fixture that resolves to an inferred 4-unit property is the fourplex.
    expect(response.results.map((r) => r.property.id)).toEqual(["prop-poplar-77"]);
    expect(response.results[0].unsupportedCriteria.find((u) => u.key === "minOccupancyPercent")).toBeDefined();
  });

  it('Example 4: "Find tenant-occupied homes with strong cash-on-cash returns." treats "strong" as a ranking preference (never an invented percentage) and correctly filters to only the mock properties with a confirmed occupied status', async () => {
    const response = await searchInvestorProperties({
      query: "Find tenant-occupied homes with strong cash-on-cash returns.",
      asOfDate: ASOF,
    });

    expect(response.criteria.occupancy).toBe("occupied");
    expect(response.criteria.minCashOnCashReturnPercent).toBeUndefined();
    expect(response.criteria.positiveCashFlow).toBe(true);

    // Milestone 4 Part 2 Batch 1A (section C): prop-maple-514 and prop-willow-1206 are the only
    // fixtures with a confirmed mock "occupied" status — every other property is honestly excluded
    // (occupancy unconfirmed), never silently passed.
    expect(response.results.map((r) => r.property.id).sort()).toEqual(["prop-maple-514", "prop-willow-1206"].sort());
    for (const result of response.results) {
      expect(result.property.occupancyStatus?.value).toBe("occupied");
    }
  });
});

describe("searchInvestorProperties — strategy end-to-end", () => {
  it("applies the fix_and_flip strategy's criteria and emphasized category when no written search overrides it", async () => {
    const response = await searchInvestorProperties({ strategy: "fix_and_flip", asOfDate: ASOF });
    expect(response.criteria.fixAndFlipFocus).toBe(true);
    expect(response.emphasizedCategories).toEqual(["flip_potential"]);
  });

  it("lets the written search's own criteria win over the strategy's criteria when both are present", async () => {
    const response = await searchInvestorProperties({ query: "vacant properties", strategy: "tenant_occupied", asOfDate: ASOF });
    // Written search said "vacant"; the tenant_occupied strategy would otherwise set occupancy="occupied".
    expect(response.criteria.occupancy).toBe("vacant");
  });

  it("attaches the section_8 strategy's deferred notice exactly like the written-search Section 8 path", async () => {
    const response = await searchInvestorProperties({ strategy: "section_8", asOfDate: ASOF });
    expect(response.criteria.section8).toBe(true);
    expect(response.emphasizedCategories).not.toContain("section_8_suitability");
    expect(response.notices.find((n) => n.code === "section8_verification_deferred")).toBeDefined();
  });
});

describe("searchInvestorProperties — ranking priority end-to-end (Batch 5A-2, Finding 2)", () => {
  it("REQUIRED EXAMPLE: written 'lower risk' + selected strategy Appreciation — emphasizedCategories stays the unchanged flat union, emphasisSignals shows written (0.45) dominating strategy (0.15)", async () => {
    const response = await searchInvestorProperties({ query: "lower risk", strategy: "appreciation", asOfDate: ASOF });

    expect(response.criteria.lowerRisk).toBe(true); // from the written query
    expect(response.criteria.appreciationFocus).toBe(true); // strategy fills the gap the written query left unset — unchanged behavior

    // emphasizedCategories: unchanged shape — still the flat, source-agnostic union.
    expect(response.emphasizedCategories).toEqual(expect.arrayContaining(["risk", "appreciation"]));
    expect(response.emphasizedCategories).toHaveLength(2);

    // emphasisSignals: the new, separately-typed transparency field — written dominates strategy.
    const risk = response.emphasisSignals.find((s) => s.category === "risk" && s.source === "written_or_filter");
    const appreciation = response.emphasisSignals.find((s) => s.category === "appreciation" && s.source === "strategy");
    expect(risk?.weight).toBeCloseTo(0.45, 10);
    expect(appreciation?.weight).toBeCloseTo(0.15, 10);
    expect(response.emphasisSignals.find((s) => s.source === "overall")?.weight).toBeCloseTo(0.4, 10);
  });

  it("a single-source search (strategy only) numerically matches pre-Batch-5A-2 behavior — same matchScore as computeMatchScore's flat-list formula would produce", async () => {
    const response = await searchInvestorProperties({ strategy: "fix_and_flip", asOfDate: ASOF });
    expect(response.emphasizedCategories).toEqual(["flip_potential"]);
    expect(response.results.length).toBeGreaterThan(0); // otherwise the loop below would vacuously pass without proving anything
    // Batch 5A-3 test-quality fix 3: single source (strategy only, no
    // written emphasis) means the tiered formula must fall back to the full
    // legacy 0.6 pool — proven here by exact equality against an
    // INDEPENDENTLY computed reference score using `computeMatchScore`
    // itself (the same legacy flat-list formula `match-score.test.ts`
    // verifies directly), not merely a plausible-range check.
    for (const result of response.results) {
      const reference = computeMatchScore(result.scoreReport, response.emphasizedCategories);
      expect(result.matchScore).toBe(reference.matchScore);
      expect(result.matchScoreStatus).toBe(reference.matchScoreStatus);
      expect(result.matchScoreConfidence).toBe(reference.matchScoreConfidence);
    }
  });
});

describe("searchInvestorProperties — filtering end-to-end", () => {
  it("filters by Detroit + price together, excluding both non-Detroit and over-budget properties", async () => {
    const response = await searchInvestorProperties({ query: "Detroit under $200,000", asOfDate: ASOF });
    const ids = response.results.map((r) => r.property.id).sort();
    expect(ids).toEqual(["prop-cedar-340", "prop-maple-514", "prop-oak-812", "prop-spruce-455"].sort());
  });

  it("returns zero results, not an error, for an impossible combination of hard filters", async () => {
    const response = await searchInvestorProperties({ query: "Detroit under $1", asOfDate: ASOF });
    expect(response.results).toEqual([]);
  });
});

describe("searchInvestorProperties — criteriaOverrides end-to-end (Milestone 4 Part 2 Batch 2)", () => {
  it("an explicit filter-panel override actually narrows real results, overriding the parsed query's own value", async () => {
    const withoutOverride = await searchInvestorProperties({ query: "Detroit under $200,000", asOfDate: ASOF });
    expect(withoutOverride.results.map((r) => r.property.id)).not.toContain("prop-poplar-77"); // $210,000, excluded by the parsed $200,000 cap
    const withOverride = await searchInvestorProperties({
      query: "Detroit under $200,000",
      criteriaOverrides: { maxPrice: 300000 },
      asOfDate: ASOF,
    });
    // Overriding maxPrice to 300000 admits prop-poplar-77 ($210,000), which the parsed $200,000 cap excluded.
    expect(withOverride.results.map((r) => r.property.id)).toContain("prop-poplar-77");
    expect(withOverride.criteria.maxPrice).toBe(300000);
    expect(withOverride.criteria.rawQuery).toBe("Detroit under $200,000"); // written query preserved for display
  });

  it("preserves the original written query for display even when overrides change filtering", async () => {
    const response = await searchInvestorProperties({
      query: "beginner-friendly properties",
      criteriaOverrides: { maxPrice: 150000 },
      asOfDate: ASOF,
    });
    expect(response.criteria.rawQuery).toBe("beginner-friendly properties");
    expect(response.criteria.beginnerFriendly).toBe(true); // parsed field untouched by the unrelated override
    expect(response.criteria.maxPrice).toBe(150000);
  });

  it("an override combines with a strategy without erasing the strategy's own criteria", async () => {
    const response = await searchInvestorProperties({
      strategy: "fix_and_flip",
      criteriaOverrides: { maxPrice: 200000 },
      asOfDate: ASOF,
    });
    expect(response.criteria.fixAndFlipFocus).toBe(true);
    expect(response.criteria.maxPrice).toBe(200000);
  });
});

describe("searchInvestorProperties — sorting end-to-end", () => {
  it("sorts by price ascending across every returned property", async () => {
    const response = await searchInvestorProperties({ sort: "price", asOfDate: ASOF });
    const prices = response.results.map((r) => r.property.price.value).filter((p): p is number => p !== null);
    const sortedPrices = [...prices].sort((a, b) => a - b);
    expect(prices).toEqual(sortedPrices);
  });

  it("defaults to best_match when no sort is specified", async () => {
    const response = await searchInvestorProperties({ asOfDate: ASOF });
    expect(response.sort).toBe("best_match");
  });
});

describe("searchInvestorProperties — missing-data honesty end-to-end", () => {
  it("surfaces a globally unsupported criterion via each result's structured unsupportedCriteria array, without duplicating it as a per-result notice (Batch 1A section E)", async () => {
    const response = await searchInvestorProperties({ query: "Section 8 in Detroit", asOfDate: ASOF });
    const withUnsupported = response.results.filter((r) => r.unsupportedCriteria.length > 0);
    expect(withUnsupported.length).toBe(response.results.length); // every Detroit result should carry the section8 unsupported flag
    for (const result of withUnsupported) {
      // The structured evaluation is still there for a future UI to explain per-property...
      expect(result.unsupportedCriteria.find((u) => u.key === "section8Verification")).toBeDefined();
      // ...but it is NOT duplicated as a per-result notice — that's disclosed once, at the response level.
      expect(result.notices.some((n) => n.code.startsWith("unsupported_"))).toBe(false);
    }
    expect(response.notices.find((n) => n.code === "section8_verification_deferred")).toBeDefined();
  });

  it("never repeats the same global notice across every property result (Batch 1A section E)", async () => {
    const response = await searchInvestorProperties({ query: "four-unit property with at least 50% occupancy", asOfDate: ASOF });
    expect(response.results.length).toBeGreaterThan(0);
    for (const result of response.results) {
      expect(result.notices.some((n) => n.code === "occupancy_percent_unsupported")).toBe(false);
    }
    // Disclosed exactly once, at the response level.
    const globalNotices = response.notices.filter((n) => n.code === "occupancy_percent_unsupported");
    expect(globalNotices).toHaveLength(1);
  });

  it("applies a real minMonthlyCashFlow hard filter against real fixture-backed financials — only the property that actually clears the bar survives", async () => {
    // Milestone 4 Part 2 Batch 1A (section B): among the 5 Detroit properties, only
    // prop-poplar-77's real, calculated monthly cash flow (~$1,146) clears a $500 bar;
    // prop-oak-812 (~$186) and prop-maple-514/prop-spruce-455 (both negative) do not,
    // and prop-cedar-340 remains unavailable (deliberately sparse) — excluded, not silently passed.
    const response = await searchInvestorProperties({ query: "Detroit with monthly cash flow of $500", asOfDate: ASOF });
    expect(response.criteria.minMonthlyCashFlow).toBe(500);
    expect(response.results.map((r) => r.property.id)).toEqual(["prop-poplar-77"]);
  });

  it("excludes a sparse property from a financial hard filter it cannot satisfy, never silently passing it", async () => {
    const response = await searchInvestorProperties({ query: "Detroit with monthly cash flow of $10", asOfDate: ASOF });
    expect(response.results.find((r) => r.property.id === "prop-cedar-340")).toBeUndefined();
  });
});

describe("searchInvestorProperties — financial-filter estimate-based notice (Batch 5A-1b, Finding 5)", () => {
  it("shows the response-level financial-filter notice exactly once when a monthly cash flow hard filter is active", async () => {
    const response = await searchInvestorProperties({ query: "Detroit with monthly cash flow of $10", asOfDate: ASOF });
    const notices = response.notices.filter((n) => n.code === "financial_filter_uses_estimates");
    expect(notices).toHaveLength(1);
    expect(notices[0].message).toBe("Financial filters use estimate-based metrics from mock and default inputs.");
  });

  it("shows the notice for a cap-rate hard filter too", async () => {
    const response = await searchInvestorProperties({ criteriaOverrides: { minCapRatePercent: 5 }, asOfDate: ASOF });
    expect(response.notices.filter((n) => n.code === "financial_filter_uses_estimates")).toHaveLength(1);
  });

  it("shows the notice for a cash-on-cash-return hard filter too", async () => {
    const response = await searchInvestorProperties({ criteriaOverrides: { minCashOnCashReturnPercent: 5 }, asOfDate: ASOF });
    expect(response.notices.filter((n) => n.code === "financial_filter_uses_estimates")).toHaveLength(1);
  });

  it("never shows the notice when no financial hard filter is active", async () => {
    const response = await searchInvestorProperties({ query: "Detroit rentals", asOfDate: ASOF });
    expect(response.notices.some((n) => n.code === "financial_filter_uses_estimates")).toBe(false);
  });

  it("is disclosed once at the response level, never duplicated per result", async () => {
    const response = await searchInvestorProperties({ query: "Detroit with monthly cash flow of $10", asOfDate: ASOF });
    for (const result of response.results) {
      expect(result.notices.some((n) => n.code === "financial_filter_uses_estimates")).toBe(false);
    }
  });
});

describe("searchInvestorProperties — determinism and repeatability", () => {
  it("returns identical output for the same options across repeated calls", async () => {
    const options = { query: "Detroit under $200,000 multifamily", sort: "cap_rate" as const, asOfDate: ASOF };
    const first = await searchInvestorProperties(options);
    const second = await searchInvestorProperties(options);
    expect(first).toEqual(second);
  });

  it("is deterministic across 5 concurrent calls", async () => {
    const options = { query: "beginner-friendly Detroit rental", asOfDate: ASOF };
    const results = await Promise.all(Array.from({ length: 5 }, () => searchInvestorProperties(options)));
    for (const r of results) {
      expect(r).toEqual(results[0]);
    }
  });
});

describe("searchInvestorProperties — match reasons", () => {
  it("gives the top best-match result at least one non-fabricated match reason when criteria are supported", async () => {
    const response = await searchInvestorProperties({ query: "Detroit under $200,000", sort: "best_match", asOfDate: ASOF });
    expect(response.results.length).toBeGreaterThan(0);
    expect(response.results[0].matchReasons.length).toBeGreaterThan(0);
    for (const reason of response.results[0].matchReasons) {
      expect(reason.text.length).toBeGreaterThan(0);
    }
  });
});

describe("searchInvestorProperties — no network, no Supabase, no environment-variable dependency, no AI", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn> | undefined;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("fetch must never be called by investor search assembly");
    });
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  it("never touches the network while assembling a search (which also rules out any Supabase HTTP call or live AI call)", async () => {
    const response = await searchInvestorProperties({ query: "Detroit multifamily", asOfDate: ASOF });
    expect(response.results.length).toBeGreaterThanOrEqual(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("works with every environment variable removed — no configuration/API-key dependency", async () => {
    const originalEnv = { ...process.env };
    for (const key of Object.keys(process.env)) {
      delete process.env[key];
    }

    let response;
    try {
      response = await searchInvestorProperties({ query: "Detroit under $150,000", asOfDate: ASOF });
    } finally {
      process.env = originalEnv;
    }

    expect(response.results.length).toBeGreaterThan(0);
  });
});

describe("searchInvestorProperties — no mutation of Part 1 fixtures or outputs", () => {
  it("leaves PROPERTY_FIXTURES byte-for-byte unchanged after running several searches", async () => {
    const before = JSON.parse(JSON.stringify(PROPERTY_FIXTURES));

    await searchInvestorProperties({ query: "Section 8 Detroit multifamily beginner-friendly under $200,000", asOfDate: ASOF });
    await searchInvestorProperties({ strategy: "fix_and_flip", sort: "cap_rate", asOfDate: ASOF });
    await searchInvestorProperties({ query: "vacant properties", asOfDate: ASOF });

    expect(PROPERTY_FIXTURES).toEqual(before);
  });

  it("returns independent result objects across two calls — mutating one response's result must not affect a fresh call's result", async () => {
    const first = await searchInvestorProperties({ query: "Detroit", asOfDate: ASOF });
    if (first.results.length === 0) return;

    // Mutate the first response's first result in place.
    (first.results[0].matchReasons as unknown[]).push({ text: "INJECTED" });

    const second = await searchInvestorProperties({ query: "Detroit", asOfDate: ASOF });
    const injected = second.results.find((r) => r.matchReasons.some((m) => m.text === "INJECTED"));
    expect(injected).toBeUndefined();
  });
});
