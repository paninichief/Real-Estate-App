import { describe, it, expect } from "vitest";
import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";
import { MockFixtureAdapter } from "@/lib/property-data/mock-fixture-adapter";

describe("PROPERTY_FIXTURES", () => {
  it("contains the expanded Milestone 4 inventory with unique ids", () => {
    expect(PROPERTY_FIXTURES.length).toBe(10);
    const ids = PROPERTY_FIXTURES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every fixture id is resolvable through MockFixtureAdapter.getById", async () => {
    const adapter = new MockFixtureAdapter();
    for (const fixture of PROPERTY_FIXTURES) {
      const property = await adapter.getById(fixture.id);
      expect(property, `expected ${fixture.id} to resolve`).not.toBeNull();
      expect(property?.id).toBe(fixture.id);
    }
  });

  it("every new fixture uses a fabricated, non-empty formatted address", () => {
    for (const fixture of PROPERTY_FIXTURES) {
      const addressValues = fixture.address.map((sv) => sv.value.formatted);
      for (const formatted of addressValues) {
        expect(formatted.length).toBeGreaterThan(0);
      }
    }
  });

  it("prop-cedar-340 is deliberately sparse (no bedrooms/bathrooms/squareFootage source data)", () => {
    const cedar = PROPERTY_FIXTURES.find((f) => f.id === "prop-cedar-340");
    expect(cedar).toBeDefined();
    expect(cedar?.bedrooms).toHaveLength(0);
    expect(cedar?.bathrooms).toHaveLength(0);
    expect(cedar?.squareFootage).toHaveLength(0);
  });

  it("does not introduce a new fixture that collides with the existing '22 Elm Court' multiple-matches case", async () => {
    const adapter = new MockFixtureAdapter();
    const result = await adapter.searchByAddress({ address: "22 elm court" });
    expect(result.status).toBe("multiple_matches");
    if (result.status === "multiple_matches") {
      expect(result.matches.map((m) => m.propertyId).sort()).toEqual(["prop-elm-il", "prop-elm-mo"]);
    }
  });
});
