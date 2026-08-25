import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ResultCard } from "@/components/investor-search/result-card";
import { runInvestorSearch } from "@/lib/investor-search/search-action";
import type { InvestorSearchResult } from "@/types/investor-search";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

async function resultFor(propertyId: string): Promise<InvestorSearchResult> {
  const response = await runInvestorSearch({ asOfDate: ASOF });
  const result = response.results.find((r) => r.property.id === propertyId);
  if (!result) throw new Error(`no result for ${propertyId}`);
  return result;
}

describe("ResultCard — property/address navigation", () => {
  it("CP-corrective: the address heading is still an accessible link, with its exact href unchanged", async () => {
    const result = await resultFor("prop-oak-812");
    render(<ResultCard result={result} viewMode="grid" photos={[]} onOpenQuickView={vi.fn()} />);

    const link = screen.getByRole("link", { name: "812 Oak Avenue" });
    expect(link).toHaveAttribute("href", "/property/prop-oak-812");
  });

  it("renders the same link/href in list view mode too", async () => {
    const result = await resultFor("prop-maple-514");
    render(<ResultCard result={result} viewMode="list" photos={[]} onOpenQuickView={vi.fn()} />);

    const link = screen.getByRole("link", { name: "514 Maple Street" });
    expect(link).toHaveAttribute("href", "/property/prop-maple-514");
  });

  it("the Quick view trigger is a separate button, never nested inside the address link", async () => {
    const result = await resultFor("prop-oak-812");
    render(<ResultCard result={result} viewMode="grid" photos={[]} onOpenQuickView={vi.fn()} />);

    const link = screen.getByRole("link", { name: "812 Oak Avenue" });
    const quickViewButton = screen.getByRole("button", { name: "Quick view" });
    expect(link.contains(quickViewButton)).toBe(false);
  });
});
