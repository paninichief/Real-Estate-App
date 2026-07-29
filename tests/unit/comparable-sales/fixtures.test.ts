import { describe, it, expect } from "vitest";
import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";
import { COMPARABLE_SALE_FIXTURES, getMockComparableSales } from "@/lib/comparable-sales/fixtures";

const ALL_COMPS = Object.values(COMPARABLE_SALE_FIXTURES).flat();

describe("COMPARABLE_SALE_FIXTURES matching", () => {
  it("every comp's subjectPropertyId matches the key it is stored under", () => {
    for (const [propertyId, comps] of Object.entries(COMPARABLE_SALE_FIXTURES)) {
      for (const comp of comps) {
        expect(comp.subjectPropertyId).toBe(propertyId);
      }
    }
  });

  it("every comp's subjectPropertyId corresponds to a real mock property", () => {
    const fixtureIds = new Set(PROPERTY_FIXTURES.map((f) => f.id));
    for (const comp of ALL_COMPS) {
      expect(fixtureIds.has(comp.subjectPropertyId), `${comp.id} references unknown property ${comp.subjectPropertyId}`).toBe(true);
    }
  });

  it("getMockComparableSales returns an empty array (not undefined) for a property with no comps", () => {
    const comps = getMockComparableSales("prop-cedar-340");
    expect(comps).toEqual([]);
  });

  it("getMockComparableSales returns an empty array for an unknown property id", () => {
    expect(getMockComparableSales("does-not-exist")).toEqual([]);
  });

  it("every mock property has a comps entry from getMockComparableSales, even if empty", () => {
    for (const fixture of PROPERTY_FIXTURES) {
      const comps = getMockComparableSales(fixture.id);
      expect(Array.isArray(comps)).toBe(true);
    }
  });
});

describe("COMPARABLE_SALE_FIXTURES honesty and shape", () => {
  it("every comp uses the mock_estimate origin (the only active Milestone 4 path)", () => {
    for (const comp of ALL_COMPS) {
      expect(comp.origin).toBe("mock_estimate");
    }
  });

  it("every comp id is unique", () => {
    const ids = ALL_COMPS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every comp has a positive sale price and non-negative distance", () => {
    for (const comp of ALL_COMPS) {
      expect(comp.salePrice).toBeGreaterThan(0);
      expect(comp.distanceMiles).toBeGreaterThanOrEqual(0);
    }
  });

  it("every comp has a parseable ISO sale date", () => {
    for (const comp of ALL_COMPS) {
      expect(Number.isNaN(Date.parse(comp.saleDate))).toBe(false);
    }
  });

  it("every comp carries at least one selection reason", () => {
    for (const comp of ALL_COMPS) {
      expect(comp.selectionReasons.length).toBeGreaterThan(0);
    }
  });
});

describe("Deliberate sparse-coverage cases", () => {
  it("prop-cedar-340 has zero comps", () => {
    expect(getMockComparableSales("prop-cedar-340")).toHaveLength(0);
  });

  it("prop-magnolia-9 has exactly one comp (insufficient for a confident valuation)", () => {
    expect(getMockComparableSales("prop-magnolia-9")).toHaveLength(1);
  });

  it("every other mock property has at least two comps", () => {
    const sparseIds = new Set(["prop-cedar-340", "prop-magnolia-9"]);
    for (const fixture of PROPERTY_FIXTURES) {
      if (sparseIds.has(fixture.id)) continue;
      const comps = getMockComparableSales(fixture.id);
      expect(comps.length, `${fixture.id} expected >= 2 comps`).toBeGreaterThanOrEqual(2);
    }
  });
});
