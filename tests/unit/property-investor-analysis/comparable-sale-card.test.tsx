import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ComparableSaleCard } from "@/components/property-investor-analysis/comparable-sale-card";
import type { ComparableSale, ScoredComparableSale } from "@/types/comparable-sale";
import type { Address } from "@/types/property";

const ADDRESS: Address = { line1: "42 Test Ave", city: "Detroit", state: "MI", zip: "48201", formatted: "42 Test Ave, Detroit, MI 48201" };

function comp(overrides: Partial<ComparableSale> = {}): ComparableSale {
  return {
    id: "comp-1",
    subjectPropertyId: "prop-test",
    origin: "mock_estimate",
    address: ADDRESS,
    salePrice: 210000,
    saleDate: "2026-05-01T00:00:00.000Z",
    pricePerSquareFoot: 140,
    distanceMiles: 0.6,
    propertyType: "single_family",
    bedrooms: 3,
    bathrooms: 2,
    squareFootage: 1500,
    lotSizeSqft: 5000,
    yearBuilt: 1975,
    condition: "good",
    renovated: false,
    units: 1,
    neighborhoodSimilarity: "same",
    selectionReasons: ["Same block, sold within 90 days"],
    ...overrides,
  };
}

function scoredComp(overrides: Partial<ScoredComparableSale> = {}): ScoredComparableSale {
  return {
    comp: comp(),
    similarityScore: 0.82,
    evidenceCoverage: 0.9,
    strength: "strong",
    similarities: ["Same property type", "Similar square footage"],
    differences: ["Built 5 years earlier"],
    factorsConsidered: ["distance", "bedrooms", "squareFootage"],
    factorsUnavailable: [],
    ...overrides,
  };
}

describe("ComparableSaleCard", () => {
  it("renders the comp's address, sale price, sale date, distance, and price per square foot", () => {
    render(<ComparableSaleCard scoredComp={scoredComp()} />);

    expect(screen.getByText("42 Test Ave, Detroit, MI 48201")).toBeInTheDocument();
    expect(screen.getByText("$210,000.00")).toBeInTheDocument();
    expect(screen.getByText("0.6 mi")).toBeInTheDocument();
    expect(screen.getByText("$140.00")).toBeInTheDocument();
  });

  it("renders similarity score and strength", () => {
    render(<ComparableSaleCard scoredComp={scoredComp()} />);
    expect(screen.getByText("82% (Strong match)")).toBeInTheDocument();
  });

  it("renders the comp's own selection reasons, similarities, and differences verbatim", () => {
    render(<ComparableSaleCard scoredComp={scoredComp()} />);

    expect(screen.getByText("Same block, sold within 90 days")).toBeInTheDocument();
    expect(screen.getByText("Same property type")).toBeInTheDocument();
    expect(screen.getByText("Built 5 years earlier")).toBeInTheDocument();
  });

  it("shows Not available for price per square foot honestly, never a fabricated number", () => {
    render(<ComparableSaleCard scoredComp={scoredComp({ comp: comp({ pricePerSquareFoot: null }) })} />);
    expect(screen.getByText("Not available")).toBeInTheDocument();
  });

  it("discloses factors unavailable rather than silently omitting them", () => {
    render(<ComparableSaleCard scoredComp={scoredComp({ factorsUnavailable: ["yearBuilt", "lotSizeSqft"] })} />);
    expect(screen.getByText(/Not compared \(data unavailable\): yearBuilt, lotSizeSqft\./)).toBeInTheDocument();
  });

  it("CP4 correction: renders factorsConsidered verbatim, in the engine's own order, when populated", () => {
    render(<ComparableSaleCard scoredComp={scoredComp({ factorsConsidered: ["distance", "bedrooms", "squareFootage"] })} />);
    expect(screen.getByText("Factors compared: distance, bedrooms, squareFootage.")).toBeInTheDocument();
  });

  it("renders no 'Factors compared' text when factorsConsidered is empty, consistent with the other optional comp lists", () => {
    render(<ComparableSaleCard scoredComp={scoredComp({ factorsConsidered: [] })} />);
    expect(screen.queryByText(/Factors compared/)).not.toBeInTheDocument();
  });
});
