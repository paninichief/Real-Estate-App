import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mapRentCastComparable, mapRentCastComparables } from "@/lib/comparable-sales/rentcast-mapper";
import { RENTCAST_SHAPED_COMPARABLE_FIXTURES } from "@/lib/comparable-sales/rentcast-shaped-fixtures";

describe("mapRentCastComparable contract", () => {
  it("maps a complete RentCast-shaped record to our ComparableSale shape", () => {
    const [record] = RENTCAST_SHAPED_COMPARABLE_FIXTURES;
    const comp = mapRentCastComparable("prop-maple-514", record);

    expect(comp).not.toBeNull();
    expect(comp?.id).toBe("rc-comp-001");
    expect(comp?.subjectPropertyId).toBe("prop-maple-514");
    expect(comp?.origin).toBe("source_reported");
    expect(comp?.propertyType).toBe("single_family");
    expect(comp?.salePrice).toBe(187500);
    expect(comp?.saleDate).toBe("2026-04-11");
    expect(comp?.distanceMiles).toBe(0.3);
    expect(comp?.pricePerSquareFoot).toBeCloseTo(187500 / 1460, 5);
    expect(comp?.address.formatted).toBe("912 Fictional Lane, Detroit, MI 48214");
  });

  it("returns null (skips the record) when a required field is missing, rather than fabricating one", () => {
    const incomplete = RENTCAST_SHAPED_COMPARABLE_FIXTURES.find((r) => r.id === "rc-comp-003-incomplete");
    expect(incomplete).toBeDefined();
    if (!incomplete) return;

    const comp = mapRentCastComparable("prop-maple-514", incomplete);
    expect(comp).toBeNull();
  });

  it("returns null when the RentCast propertyType has no mapping to our supported types", () => {
    const unmapped = RENTCAST_SHAPED_COMPARABLE_FIXTURES.find((r) => r.id === "rc-comp-004-unmapped-type");
    expect(unmapped).toBeDefined();
    if (!unmapped) return;

    const comp = mapRentCastComparable("prop-maple-514", unmapped);
    expect(comp).toBeNull();
  });

  it("leaves fields RentCast's comps response has no equivalent for as honestly null/unknown, never guessed", () => {
    const [record] = RENTCAST_SHAPED_COMPARABLE_FIXTURES;
    const comp = mapRentCastComparable("prop-maple-514", record);

    expect(comp?.condition).toBeNull();
    expect(comp?.renovated).toBeNull();
    expect(comp?.units).toBeNull();
    expect(comp?.neighborhoodSimilarity).toBe("unknown");
    expect(comp?.selectionReasons).toEqual([]);
  });

  it("pricePerSquareFoot is null when square footage is not reported", () => {
    const comp = mapRentCastComparable("prop-maple-514", {
      id: "rc-no-sqft",
      propertyType: "Single Family",
      price: 100000,
      removedDate: "2026-01-01",
      distance: 0.5,
    });

    expect(comp).not.toBeNull();
    expect(comp?.pricePerSquareFoot).toBeNull();
  });
});

describe("mapRentCastComparables (batch)", () => {
  it("maps every valid record and silently drops the ones that can't be honestly mapped", () => {
    const comps = mapRentCastComparables("prop-maple-514", RENTCAST_SHAPED_COMPARABLE_FIXTURES);

    // 4 fixture records in; 1 is missing removedDate, 1 has an unmapped
    // propertyType -> only 2 should survive.
    expect(comps).toHaveLength(2);
    expect(comps.map((c) => c.id).sort()).toEqual(["rc-comp-001", "rc-comp-002"]);
    expect(comps.every((c) => c.origin === "source_reported")).toBe(true);
    expect(comps.every((c) => c.subjectPropertyId === "prop-maple-514")).toBe(true);
  });
});

describe("no real network request is ever attempted", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn> | undefined;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("fetch must never be called by the RentCast-shaped comps mapper");
    });
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  it("mapping hard-coded fixture JSON never touches the network", () => {
    const comps = mapRentCastComparables("prop-maple-514", RENTCAST_SHAPED_COMPARABLE_FIXTURES);

    expect(comps.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("mapping a single record never touches the network", () => {
    mapRentCastComparable("prop-maple-514", RENTCAST_SHAPED_COMPARABLE_FIXTURES[0]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("no RentCast credentials are read", () => {
  it("mapping fixture JSON does not depend on any RENTCAST-prefixed environment variable", () => {
    const originalEnv = { ...process.env };
    for (const key of Object.keys(process.env)) {
      if (key.toUpperCase().includes("RENTCAST")) delete process.env[key];
    }

    expect(() => mapRentCastComparables("prop-maple-514", RENTCAST_SHAPED_COMPARABLE_FIXTURES)).not.toThrow();

    process.env = originalEnv;
  });
});
