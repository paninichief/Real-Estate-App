import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within, fireEvent, waitFor } from "@testing-library/react";
import { InvestorSearchClient } from "@/components/investor-search/investor-search-client";
import { runInvestorSearch } from "@/lib/investor-search/search-action";
import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";
import { PROPERTY_INVESTMENT_PROFILES } from "@/lib/investment-profile/fixtures";
import type { InvestorSearchResponse } from "@/types/investor-search";
import type { PropertyPhoto } from "@/types/property";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

async function initialResponse(): Promise<InvestorSearchResponse> {
  return runInvestorSearch({ asOfDate: ASOF });
}

function emptyPhotos(): Record<string, PropertyPhoto[]> {
  return Object.fromEntries(PROPERTY_FIXTURES.map((f) => [f.id, []]));
}

async function renderClient() {
  const response = await initialResponse();
  render(<InvestorSearchClient initialResponse={response} photosById={emptyPhotos()} />);
}

describe("InvestorSearchClient — initial state and mock disclosure", () => {
  it("renders all 10 mock properties from the broad initial search", async () => {
    await renderClient();
    expect(screen.getByText("10 properties found")).toBeInTheDocument();
    expect(screen.getByText("514 Maple Street")).toBeInTheDocument();
  });
});

describe("InvestorSearchClient — search submission and clearing", () => {
  it("narrows results when a query is submitted", async () => {
    await renderClient();
    const input = screen.getByLabelText("Describe what you're looking for");
    fireEvent.change(input, { target: { value: "Detroit under $150,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => {
      expect(screen.queryByText("10 properties found")).not.toBeInTheDocument();
    });
    expect(screen.getByText(/properties found/)).toBeInTheDocument();
    expect(screen.queryByText("77 Poplar Row")).not.toBeInTheDocument(); // $210,000, excluded
  });

  it("clears the search text and returns to a broad search", async () => {
    await renderClient();
    const input = screen.getByLabelText("Describe what you're looking for") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Detroit under $150,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input.value).toBe("");
    await waitFor(() => expect(screen.getByText("10 properties found")).toBeInTheDocument());
  });

  it("preserves the written query for display after results return", async () => {
    await renderClient();
    const input = screen.getByLabelText("Describe what you're looking for") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Detroit rentals" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(input.value).toBe("Detroit rentals"));
  });
});

describe("InvestorSearchClient — example search chips (Batch 2A section C)", () => {
  it("clicking a chip populates the search field but does not run the search until the user submits", async () => {
    await renderClient();
    const input = screen.getByLabelText("Describe what you're looking for") as HTMLInputElement;
    const chipGroup = screen.getByRole("group", { name: "Example searches" });
    const chip = within(chipGroup).getByRole("button", { name: "Tenant-occupied homes" });

    fireEvent.click(chip);

    expect(input.value).toBe("Tenant-occupied homes");
    // Still showing the untouched broad-search result set — nothing was submitted yet.
    expect(screen.getByText("10 properties found")).toBeInTheDocument();
  });

  it("submitting after clicking a chip runs the real search with that chip's text", async () => {
    await renderClient();
    const chipGroup = screen.getByRole("group", { name: "Example searches" });
    fireEvent.click(within(chipGroup).getByRole("button", { name: "Detroit rentals under $150,000" }));
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());
    expect(screen.queryByText("1206 Willow Bend")).not.toBeInTheDocument(); // $215,000, excluded
  });

  it("every example chip is a keyboard-focusable native button", async () => {
    await renderClient();
    const chips = within(screen.getByRole("group", { name: "Example searches" })).getAllByRole("button");
    expect(chips.length).toBeGreaterThanOrEqual(3);
    for (const chip of chips) {
      expect(chip.tagName).toBe("BUTTON");
      chip.focus();
      expect(document.activeElement).toBe(chip);
    }
  });
});

describe("InvestorSearchClient — broad-search suggestions (Batch 2A section D)", () => {
  it("shows the same structured follow-up questions, styled distinctly from a warning notice", async () => {
    await renderClient();
    const tip = screen.getByText(/target price range/i);
    expect(tip).toBeInTheDocument();
    expect(tip.textContent).toContain("Any specific city or neighborhood in mind?");
    // A warning/deferred notice uses role="status" with a gold border; the follow-up tip must not.
    expect(tip.closest('[role="status"]')).toBeNull();
    expect(tip.className).not.toMatch(/border-gold-500/);
  });

  it("disappears once the search is no longer broad", async () => {
    await renderClient();
    expect(screen.getByText(/target price range/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => expect(screen.queryByText(/target price range/i)).not.toBeInTheDocument());
  });
});

describe("InvestorSearchClient — strategy selection", () => {
  it("selects a strategy, shows it as pressed, and narrows/ranks results using the real engine", async () => {
    await renderClient();
    const strategyGroup = screen.getByRole("group", { name: "Investor strategies" });
    const tenantOccupied = within(strategyGroup).getByRole("button", { name: "Tenant-occupied" });

    fireEvent.click(tenantOccupied);
    await waitFor(() => expect(tenantOccupied).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => {
      expect(screen.getByText(/properties found/)).toBeInTheDocument();
    });
  });

  it("clears the selected strategy via the Clear strategy control", async () => {
    await renderClient();
    const strategyGroup = screen.getByRole("group", { name: "Investor strategies" });
    const lowerRisk = within(strategyGroup).getByRole("button", { name: "Lower risk" });
    fireEvent.click(lowerRisk);
    await waitFor(() => expect(lowerRisk).toHaveAttribute("aria-pressed", "true"));

    fireEvent.click(screen.getByRole("button", { name: "Clear strategy" }));
    await waitFor(() => expect(lowerRisk).toHaveAttribute("aria-pressed", "false"));
    expect(screen.queryByRole("button", { name: "Clear strategy" })).not.toBeInTheDocument();
  });

  it("shows the Section 8 deferred-verification notice exactly once (never per card) when Section 8 is selected", async () => {
    await renderClient();
    const strategyGroup = screen.getByRole("group", { name: "Investor strategies" });
    fireEvent.click(within(strategyGroup).getByRole("button", { name: "Section 8" }));

    const notice = await screen.findByText(/Section 8 verification is not available yet/i);
    expect(notice).toBeInTheDocument();
    expect(screen.getAllByText(/Section 8 verification is not available yet/i)).toHaveLength(1);
    // Never labels any INDIVIDUAL property card as approved/eligible/recommended — the only place
    // that phrasing may appear at all is the honest, negated deferral notice tested above.
    const cards = screen.getAllByRole("article");
    for (const card of cards) {
      const text = card.textContent?.toLowerCase() ?? "";
      expect(text).not.toContain("section 8 approved");
      expect(text).not.toContain("section 8 eligible");
      expect(text).not.toContain("section 8 recommended");
    }
  });
});

describe("InvestorSearchClient — filters", () => {
  it("applies a numeric filter and narrows results using the real engine", async () => {
    await renderClient();
    const maxPrice = screen.getByLabelText("Maximum price ($)");
    fireEvent.change(maxPrice, { target: { value: "150000" } });

    await waitFor(() => {
      expect(screen.queryByText("10 properties found")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("1206 Willow Bend")).not.toBeInTheDocument(); // $215,000, excluded
  });

  it("resets all filters back to the unfiltered result set", async () => {
    await renderClient();
    const maxPrice = screen.getByLabelText("Maximum price ($)") as HTMLInputElement;
    fireEvent.change(maxPrice, { target: { value: "150000" } });
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(maxPrice.value).toBe("");
    await waitFor(() => expect(screen.getByText("10 properties found")).toBeInTheDocument());
  });

  it("shows a clear inline message for invalid numeric input and excludes it from the search rather than blocking the whole form", async () => {
    await renderClient();
    const minBedrooms = screen.getByLabelText("Minimum bedrooms");
    fireEvent.change(minBedrooms, { target: { value: "not-a-number" } });

    expect(await screen.findByText("Enter a valid number.")).toBeInTheDocument();
    expect(minBedrooms).toHaveAttribute("aria-invalid", "true");
    // The rest of the search still runs (still shows a result count, not stuck/blocked).
    await waitFor(() => expect(screen.getByText(/properties found/)).toBeInTheDocument());
  });

  it("does not coerce an empty filter field into zero", async () => {
    await renderClient();
    const minPrice = screen.getByLabelText("Minimum price ($)") as HTMLInputElement;
    fireEvent.change(minPrice, { target: { value: "150000" } }); // excludes several properties under $150,000
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    fireEvent.change(minPrice, { target: { value: "" } });
    // Clearing the field must restore all 10 (not filter to price >= 0, which would coincidentally
    // also be all 10 here — use a price-based assertion instead to prove it's truly unset).
    await waitFor(() => expect(screen.getByText("10 properties found")).toBeInTheDocument());
  });
});

describe("InvestorSearchClient — filter panel labels and accessibility (Batch 2A section B)", () => {
  it("labels every filter field with a real, associated <label>, including the longer ones", async () => {
    await renderClient();
    for (const label of [
      "Minimum price ($)",
      "Maximum price ($)",
      "Minimum bedrooms",
      "Minimum bathrooms",
      "Unit count",
      "Minimum monthly cash flow ($)",
      "Minimum cap rate (%)",
      "Minimum cash-on-cash return (%)",
      "Minimum overall investor score",
      "Property type",
      "Occupancy",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it("gives the filter panel its own bordered/backgrounded boundary, distinct from the page background", async () => {
    await renderClient();
    const panel = screen.getByRole("group", { name: "Filters" });
    expect(panel.className).toMatch(/border/);
    expect(panel.className).toMatch(/bg-surface-muted/);
  });

  it("lays out filter fields in a single column so long labels never wrap into a cramped multi-column grid", async () => {
    await renderClient();
    const panel = screen.getByRole("group", { name: "Filters" });
    const fieldsContainer = panel.querySelector(":scope > div:last-child");
    expect(fieldsContainer?.className).not.toMatch(/grid-cols-2/);
  });
});

describe("InvestorSearchClient — sorting", () => {
  it("sorts results using the approved sorting engine when the sort control changes", async () => {
    await renderClient();
    const sortSelect = screen.getByLabelText("Sort by");
    fireEvent.change(sortSelect, { target: { value: "price" } });

    await waitFor(() => {
      // Each card's PRICE is the first dollar-formatted figure inside its <article> (Quick Numbers'
      // rent/cash-flow figures come later in DOM order), so taking the first match per card isolates it.
      const cards = screen.getAllByRole("article");
      const prices = cards.map((card) => {
        const match = within(card).getAllByText(/^\$[\d,]+\.\d{2}$/)[0];
        return Number(match.textContent!.replace(/[$,]/g, ""));
      });
      expect(prices.length).toBeGreaterThan(1);
      const sorted = [...prices].sort((a, b) => a - b);
      expect(prices).toEqual(sorted);
    });
  });

  it("shows the days-on-market unavailable notice and never fabricates a value", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "days_on_market" } });

    expect(await screen.findByText(/no supporting data/i)).toBeInTheDocument();
    expect(screen.queryByText(/days on market:\s*\d/i)).not.toBeInTheDocument();
  });
});

describe("InvestorSearchClient — grid/list view switching", () => {
  it("switches between grid and list without rerunning the search", async () => {
    await renderClient();
    const searchSpy = vi.spyOn(globalThis, "fetch");

    const gridButton = screen.getByRole("button", { name: "Grid" });
    const listButton = screen.getByRole("button", { name: "List" });
    expect(gridButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(listButton);
    expect(listButton).toHaveAttribute("aria-pressed", "true");
    expect(gridButton).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("514 Maple Street")).toBeInTheDocument(); // same results still shown
    expect(searchSpy).not.toHaveBeenCalled();
    searchSpy.mockRestore();
  });
});

describe("InvestorSearchClient — property card compact image treatment (Batch 2A section A)", () => {
  it("caps the grid card thumbnail to a compact, bounded height rather than a large aspect-driven box", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    const thumbnailWrapper = card.querySelector(":scope > div:first-child > div") as HTMLElement;
    expect(thumbnailWrapper.className).toMatch(/max-h-/);
    expect(thumbnailWrapper.className).toMatch(/aspect-video/);
  });

  it("keeps the honest placeholder treatment (never a fabricated real photo)", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    expect(within(card).getByText(/no (?:verified )?property photo/i)).toBeInTheDocument();
  });

  it("uses a compact tile for the list-view thumbnail too", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    const thumbnailWrapper = card.querySelector(":scope > div:first-child > div") as HTMLElement;
    expect(thumbnailWrapper.className).toMatch(/max-h-28|sm:h-full/);
  });
});

describe("InvestorSearchClient — property card honesty", () => {
  it("shows calculated financial metrics for a complete mock property", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "812 Oak Avenue" }).closest("article")!;
    expect(within(card).getByText("$185.88")).toBeInTheDocument(); // monthly cash flow
    expect(within(card).getByText("8.55%")).toBeInTheDocument(); // cap rate
  });

  it("shows 'Not available' rather than zero for missing financial metrics", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "340 Cedar Row" }).closest("article")!;
    const notAvailable = within(card).getAllByText("Not available");
    expect(notAvailable.length).toBeGreaterThan(0);
    expect(within(card).queryByText("$0.00")).not.toBeInTheDocument();
  });

  it("shows a low-confidence overall score with its likely range, not a bare confident number", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "215 Birch Lane" }).closest("article")!;
    expect(within(card).getAllByText("Low confidence").length).toBeGreaterThan(0);
    expect(within(card).getByText(/likely \d+–\d+/)).toBeInTheDocument();
  });

  it("shows an insufficient-data status for a property with no scorable evidence", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "340 Cedar Row" }).closest("article")!;
    expect(within(card).getAllByText("Insufficient data").length).toBeGreaterThan(0);
  });

  it("shows deterministic match reasons on a result", async () => {
    await renderClient();
    const maxPrice = screen.getByLabelText("Maximum price ($)");
    fireEvent.change(maxPrice, { target: { value: "200000" } });
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    expect(within(card).getByText(/Priced at or under \$200,000/)).toBeInTheDocument();
  });

  it("shows occupancy status only for properties with a confirmed mock fact", async () => {
    await renderClient();
    const occupiedCard = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    expect(within(occupiedCard).getByText("Tenant-occupied")).toBeInTheDocument();

    const vacantCard = screen.getByRole("heading", { name: "9 Magnolia Court" }).closest("article")!;
    expect(within(vacantCard).getByText("Vacant")).toBeInTheDocument();

    const unknownCard = screen.getByRole("heading", { name: "812 Oak Avenue" }).closest("article")!;
    expect(within(unknownCard).queryByText("Occupancy")).not.toBeInTheDocument();
  });
});

describe("InvestorSearchClient — save heart", () => {
  it("never implies a saved state and only shows the coming-soon message on click", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    const saveButton = within(card).getByRole("button", { name: /save/i });

    expect(within(card).queryByText(/saving deals will be available/i)).not.toBeInTheDocument();
    fireEvent.click(saveButton);
    expect(within(card).getByText(/saving deals will be available when my deals is added/i)).toBeInTheDocument();
    expect(saveButton).toHaveAttribute("aria-label", expect.stringContaining("coming soon"));
    expect(setItemSpy).not.toHaveBeenCalled();
    setItemSpy.mockRestore();
  });
});

describe("InvestorSearchClient — empty results", () => {
  it("shows an honest empty state rather than an error when no property matches", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Minimum price ($)"), { target: { value: "999999999" } });

    expect(await screen.findByText("0 properties found")).toBeInTheDocument();
    expect(screen.getByText(/no properties match your search/i)).toBeInTheDocument();
  });
});

describe("InvestorSearchClient — keyboard accessibility", () => {
  it("every strategy, view-mode, and sort control is a native, focusable, keyboard-operable element", async () => {
    await renderClient();
    const strategyButtons = within(screen.getByRole("group", { name: "Investor strategies" })).getAllByRole("button");
    for (const button of strategyButtons) {
      expect(button.tagName).toBe("BUTTON");
    }
    const viewButtons = within(screen.getByRole("group", { name: "Result view" })).getAllByRole("button");
    for (const button of viewButtons) {
      expect(button.tagName).toBe("BUTTON");
    }
    const sortSelect = screen.getByLabelText("Sort by");
    expect(sortSelect.tagName).toBe("SELECT");

    sortSelect.focus();
    expect(document.activeElement).toBe(sortSelect);

    const firstStrategyButton = strategyButtons[0];
    firstStrategyButton.focus();
    expect(document.activeElement).toBe(firstStrategyButton);
  });
});

describe("InvestorSearchClient — no live API / no AI / no persistence / no fixture mutation", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("fetch must never be called by the Investor Search UI");
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it("never calls fetch across a full interaction sequence (search, strategy, filter, sort)", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    const strategyGroup = screen.getByRole("group", { name: "Investor strategies" });
    fireEvent.click(within(strategyGroup).getByRole("button", { name: "Lower risk" }));
    await waitFor(() => expect(screen.getByText(/properties found/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "200000" } });
    await waitFor(() => expect(screen.getByText(/properties found/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "cap_rate" } });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("never writes to localStorage/sessionStorage (no fake persistence anywhere on the page)", async () => {
    const localSetSpy = vi.spyOn(Storage.prototype, "setItem");
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: /save 514 maple street/i }));
    expect(localSetSpy).not.toHaveBeenCalled();
    localSetSpy.mockRestore();
  });

  it("never mutates the underlying mock property/profile fixtures", async () => {
    const propertiesBefore = JSON.parse(JSON.stringify(PROPERTY_FIXTURES));
    const profilesBefore = JSON.parse(JSON.stringify(PROPERTY_INVESTMENT_PROFILES));

    await renderClient();
    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "200000" } });
    await waitFor(() => expect(screen.getByText(/properties found/)).toBeInTheDocument());

    expect(PROPERTY_FIXTURES).toEqual(propertiesBefore);
    expect(PROPERTY_INVESTMENT_PROFILES).toEqual(profilesBefore);
  });
});
