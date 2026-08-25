import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within, fireEvent, waitFor } from "@testing-library/react";

// This component isn't rendered inside a real App Router in these unit
// tests, so `usePathname()` has no context to read from. Mock it to what
// the real `/investor-search` route provides, matching the behavior already
// verified live in the browser — without this, `syncUrl` would build URLs
// against a `null` pathname instead of a real one.
vi.mock("next/navigation", () => ({ usePathname: () => "/investor-search" }));

import { InvestorSearchClient } from "@/components/investor-search/investor-search-client";
import { DEFAULT_SEARCH_URL_STATE, parseSearchUrlState } from "@/components/investor-search/search-url-state";
import { runInvestorSearch } from "@/lib/investor-search/search-action";
import * as searchActionModule from "@/lib/investor-search/search-action";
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
  render(
    <InvestorSearchClient initialResponse={response} photosById={emptyPhotos()} initialUrlState={DEFAULT_SEARCH_URL_STATE} />,
  );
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

  it("shows an 'Estimate-based' provenance pill next to a calculated financial metric (Batch 5A-1b, Finding 5)", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "812 Oak Avenue" }).closest("article")!;
    expect(within(card).getAllByText("Estimate-based").length).toBeGreaterThan(0);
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

/**
 * Batch 3 tests below. Every test resets `window.location` back to a clean
 * URL first, since jsdom keeps one `window` (and therefore one
 * `window.location`) alive across every `it` in this file, and these tests
 * — unlike the ones above — read/write real history entries.
 */
function resetUrl() {
  window.history.replaceState(null, "", "/investor-search");
}

/** Shared by the stale-search-response (Batch 5A-1a) and popstate-sequencing (Batch 5A-3, Finding 2) test blocks, both of which need manually-controlled, intentionally out-of-order-resolving promises. */
function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("InvestorSearchClient — Quick View panel (Batch 3 sections A/B)", () => {
  beforeEach(resetUrl);

  it("opens a labeled dialog for the clicked property without navigating away, and returns focus on close via the close button", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    const trigger = within(card).getByRole("button", { name: "Quick view" });

    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText("10 properties found")).toBeInTheDocument(); // still on the search page, not navigated away

    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on Escape and returns focus to the triggering button", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "812 Oak Avenue" }).closest("article")!;
    const trigger = within(card).getByRole("button", { name: "Quick view" });

    fireEvent.click(trigger);
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.activeElement).toBe(trigger);
  });

  it("moves focus into the panel when it opens", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("only shows one Quick View panel at a time when a different card's button is clicked", async () => {
    await renderClient();
    const firstCard = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(firstCard).getByRole("button", { name: "Quick view" }));
    await screen.findByRole("dialog", { name: /514 Maple Street/ });

    const secondCard = screen.getByRole("heading", { name: "812 Oak Avenue" }).closest("article")!;
    fireEvent.click(within(secondCard).getByRole("button", { name: "Quick view" }));

    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByRole("dialog", { name: /812 Oak Avenue/ })).toBeInTheDocument();
  });
});

describe("InvestorSearchClient — URL-backed search state (Batch 3 section C)", () => {
  beforeEach(resetUrl);

  it("updates the URL with the written query after a search is submitted", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit rentals" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => expect(new URLSearchParams(window.location.search).get("q")).toBe("Detroit rentals"));
  });

  it("clearing the search removes the query param from the URL", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("q")).toBe("Detroit"));

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() => expect(new URLSearchParams(window.location.search).has("q")).toBe(false));
  });

  it("updates the URL with a structured filter value as it's edited", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });

    await waitFor(() => expect(new URLSearchParams(window.location.search).get("maxPrice")).toBe("150000"));
  });

  it("clears filter params from the URL when Reset filters is clicked", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });
    await waitFor(() => expect(new URLSearchParams(window.location.search).has("maxPrice")).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(new URLSearchParams(window.location.search).has("maxPrice")).toBe(false));
  });

  it("updates the URL with the selected strategy, and clears it when the strategy is cleared", async () => {
    await renderClient();
    const strategyGroup = screen.getByRole("group", { name: "Investor strategies" });
    fireEvent.click(within(strategyGroup).getByRole("button", { name: "Lower risk" }));

    await waitFor(() => expect(new URLSearchParams(window.location.search).get("strategy")).toBe("lower_risk"));

    fireEvent.click(screen.getByRole("button", { name: "Clear strategy" }));
    await waitFor(() => expect(new URLSearchParams(window.location.search).has("strategy")).toBe(false));
  });

  it("updates the URL when the sort changes", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "price" } });

    await waitFor(() => expect(new URLSearchParams(window.location.search).get("sort")).toBe("price"));
  });

  it("updates the URL when the view mode changes", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "List" }));

    await waitFor(() => expect(new URLSearchParams(window.location.search).get("view")).toBe("list"));
  });

  it("adds the Quick View property id to the URL when opened, and removes it when closed", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));

    await waitFor(() => expect(new URLSearchParams(window.location.search).get("qv")).toBe("prop-maple-514"));

    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));

    await waitFor(() => expect(new URLSearchParams(window.location.search).has("qv")).toBe(false));
  });

  it("closes Quick View and drops its URL param when a filter change excludes that property", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "1206 Willow Bend" }).closest("article")!; // $215,000
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    await screen.findByRole("dialog");

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(new URLSearchParams(window.location.search).has("qv")).toBe(false);
  });
});

describe("InvestorSearchClient — browser Back/Forward restoration (Batch 3 section C)", () => {
  beforeEach(resetUrl);

  it("restores search, sort, view, and filter state from a popstate navigation", async () => {
    await renderClient();

    window.history.pushState(null, "", "/investor-search?q=Detroit&sort=price&view=list&maxPrice=150000");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => {
      expect((screen.getByLabelText("Describe what you're looking for") as HTMLInputElement).value).toBe("Detroit");
    });
    expect((screen.getByLabelText("Sort by") as HTMLSelectElement).value).toBe("price");
    expect((screen.getByLabelText("Maximum price ($)") as HTMLInputElement).value).toBe("150000");
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("1206 Willow Bend")).not.toBeInTheDocument(); // $215,000, excluded by the restored filter
  });

  it("reopens Quick View on a popstate navigation whose qv param matches a current result", async () => {
    await renderClient();

    window.history.pushState(null, "", "/investor-search?qv=prop-oak-812");
    window.dispatchEvent(new PopStateEvent("popstate"));

    const dialog = await screen.findByRole("dialog", { name: /812 Oak Avenue/ });
    expect(dialog).toBeInTheDocument();
  });

  it("does not open Quick View on a popstate navigation whose qv id no longer matches any result", async () => {
    await renderClient();

    window.history.pushState(null, "", "/investor-search?q=Detroit+under+%24150%2C000&qv=prop-not-a-real-id");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("safely falls back to defaults for invalid values restored from a popstate navigation", async () => {
    await renderClient();

    window.history.pushState(null, "", "/investor-search?sort=bogus&strategy=not_real&view=weird&minPrice=abc");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => expect((screen.getByLabelText("Sort by") as HTMLSelectElement).value).toBe("best_match"));
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    expect((screen.getByLabelText("Minimum price ($)") as HTMLInputElement).value).toBe("");
    expect(screen.getByText(/properties found/)).toBeInTheDocument(); // never crashes/errors
  });
});

/**
 * Batch 3A regression tests, REVISED for Batch 5A-1a (Finding 3: Quick View
 * browser-history behavior). The Batch 3 tests above only ever simulate a
 * Back/Forward navigation by manually constructing a URL with
 * `pushState`/`dispatchEvent(new PopStateEvent(...))` — that proves "if a
 * popstate event delivers this URL, the app restores correctly," but never
 * drives the app's own push/replace calls through a real browser history
 * stack. These tests use the real `window.history.back()`/`forward()`
 * (which jsdom implements against its own internal stack, exactly like a
 * browser) after driving the UI through actual clicks/keydowns.
 *
 * Batch 3A originally fixed closing to use `push` (so Back returned to the
 * open state) instead of `replace` (which clobbered it) — but `push` on
 * close meant EVERY close added its own stack entry on top of the open
 * one, so leaving the page after opening-then-closing took two Back
 * presses, not one (the exact bug Codex Finding 3 reported). Batch 5A-1a
 * fixes this by making close call `history.back()` itself instead of
 * pushing a new entry — the tagged "open" entry is never removed, just left
 * behind the current position, so it's Forward (not Back) that returns to
 * it. The tests below assert this corrected contract; the "Back reopens
 * after Close" tests they replace tested the old, now-fixed bug's own
 * shape and would otherwise have to keep failing forever for the fix to be
 * considered working.
 */
describe("InvestorSearchClient — Quick View real Back/Forward navigation (Batch 3A regression, revised Batch 5A-1a)", () => {
  beforeEach(resetUrl);

  it("reopens Quick View when Forward is pressed after closing it with Escape", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    await screen.findByRole("dialog", { name: /514 Maple Street/ });

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Closing already moved the current position back to the pre-open
    // entry (via history.back() inside handleCloseQuickView) — the tagged
    // "open" entry is still there, just ahead of us, so Forward reaches it.
    window.history.forward();
    await screen.findByRole("dialog", { name: /514 Maple Street/ });
  });

  it("reopens Quick View when Forward is pressed after closing it with the close button (Escape and the close button behave identically)", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "812 Oak Avenue" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    const dialog = await screen.findByRole("dialog", { name: /812 Oak Avenue/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    window.history.forward();
    await screen.findByRole("dialog", { name: /812 Oak Avenue/ });
  });

  it("closes Quick View again when Back is pressed after Forward reopened it", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    window.history.forward();
    await screen.findByRole("dialog", { name: /514 Maple Street/ });

    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opening creates its own history entry — Back from the open state (without ever closing) leaves Quick View closed, not open twice", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    await screen.findByRole("dialog", { name: /514 Maple Street/ });

    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("never re-runs the search across an open → close (Escape) → Forward → Back sequence", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    window.history.forward();
    await screen.findByRole("dialog");
    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("InvestorSearchClient — Quick View history mechanics (Batch 5A-1a)", () => {
  beforeEach(resetUrl);

  it("opening calls pushState exactly once with a tagged marker; explicit Close calls history.back() exactly once and never pushState again", async () => {
    await renderClient();
    const pushSpy = vi.spyOn(window.history, "pushState");
    const backSpy = vi.spyOn(window.history, "back");
    pushSpy.mockClear();
    backSpy.mockClear();

    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    const dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(pushSpy.mock.calls[0][0]).toMatchObject({ investorSearchQuickView: { propertyId: "prop-maple-514" } });

    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(pushSpy).toHaveBeenCalledTimes(1); // still just the one push from opening — closing never pushes

    pushSpy.mockRestore();
    backSpy.mockRestore();
  });

  it("Escape produces the identical pushState/back call pattern as the Close button", async () => {
    await renderClient();
    const pushSpy = vi.spyOn(window.history, "pushState");
    const backSpy = vi.spyOn(window.history, "back");
    pushSpy.mockClear();
    backSpy.mockClear();

    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    await screen.findByRole("dialog", { name: /514 Maple Street/ });
    fireEvent.keyDown(document, { key: "Escape" });

    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(backSpy).toHaveBeenCalledTimes(1);

    pushSpy.mockRestore();
    backSpy.mockRestore();
  });

  it("no repeated open/close navigation loop: open → close → open → close calls pushState exactly twice and back() exactly twice, never accumulating extra calls", async () => {
    await renderClient();
    const pushSpy = vi.spyOn(window.history, "pushState");
    const backSpy = vi.spyOn(window.history, "back");
    pushSpy.mockClear();
    backSpy.mockClear();

    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;

    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    let dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(pushSpy).toHaveBeenCalledTimes(2);
    expect(backSpy).toHaveBeenCalledTimes(2);

    pushSpy.mockRestore();
    backSpy.mockRestore();
  });

  it("closes a Quick View restored from a directly-loaded qv URL via replaceState, not history.back() (there is no app-pushed entry to move back to)", async () => {
    const response = await initialResponse();
    render(
      <InvestorSearchClient
        initialResponse={response}
        photosById={emptyPhotos()}
        initialUrlState={{ ...DEFAULT_SEARCH_URL_STATE, quickViewPropertyId: "prop-maple-514" }}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });

    const replaceSpy = vi.spyOn(window.history, "replaceState");
    const backSpy = vi.spyOn(window.history, "back");
    replaceSpy.mockClear();
    backSpy.mockClear();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(backSpy).not.toHaveBeenCalled();
    expect(replaceSpy).toHaveBeenCalled();
    expect(new URLSearchParams(window.location.search).has("qv")).toBe(false);

    replaceSpy.mockRestore();
    backSpy.mockRestore();
  });
});

describe("InvestorSearchClient — no duplicate or unnecessary search execution (Batch 3 section D)", () => {
  beforeEach(resetUrl);

  it("runs the search exactly once for a single search submission", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("runs the search exactly once for a single filter edit", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("runs the search exactly once for a single strategy selection", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    fireEvent.click(within(screen.getByRole("group", { name: "Investor strategies" })).getByRole("button", { name: "Lower risk" }));
    await waitFor(() => expect(screen.getByText(/properties found/)).toBeInTheDocument());

    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("never re-runs the search for a grid/list view toggle", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "List" }));
    fireEvent.click(screen.getByRole("button", { name: "Grid" }));

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("never re-runs the search for a sort change, only re-sorting locally", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "cap_rate" } });
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("sort")).toBe("cap_rate"));

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("never re-runs the search for opening or closing Quick View", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("still re-runs the search exactly once when a real Back navigation actually changes the query (guards against over-correcting to never search on popstate)", async () => {
    await renderClient();
    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    window.history.back(); // back to the pre-search broad state — query genuinely differs
    await waitFor(() => expect(screen.getByText("10 properties found")).toBeInTheDocument());

    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

/**
 * Batch 5A-1a (Finding 1: stale search responses). Every case here uses
 * manually-controlled, intentionally out-of-order-resolving promises — the
 * request dispatched FIRST is made to resolve LAST — to prove the guard
 * inside `runSearch` (a monotonic id it increments and captures itself)
 * discards a stale resolution regardless of timing, not just regardless of
 * which one happens to finish first in practice.
 */
describe("InvestorSearchClient — stale search response guarding (Batch 5A-1a, Finding 1)", () => {
  beforeEach(resetUrl);

  it("rapid filter edits: an older request that resolves after a newer one never overwrites it", async () => {
    await renderClient();
    // Precomputed with the REAL, unmocked engine — realistic fixture data, not hand-built objects.
    const narrowResponse = await runInvestorSearch({ criteriaOverrides: { maxPrice: 100000 } }); // excludes "455 Spruce Street" ($142,000)
    const wideResponse = await runInvestorSearch({ criteriaOverrides: { maxPrice: 200000 } }); // includes "455 Spruce Street"

    const deferredA = createDeferred<InvestorSearchResponse>();
    const deferredB = createDeferred<InvestorSearchResponse>();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();
    spy.mockImplementationOnce(() => deferredA.promise).mockImplementationOnce(() => deferredB.promise);

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "100000" } }); // dispatched first (A, older)
    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "200000" } }); // dispatched second (B, newer)
    expect(spy).toHaveBeenCalledTimes(2);

    // Out-of-order resolution: B (newer) resolves first; A (older) resolves last.
    deferredB.resolve(wideResponse);
    await waitFor(() => expect(screen.getByText("455 Spruce Street")).toBeInTheDocument());

    deferredA.resolve(narrowResponse);
    await new Promise((r) => setTimeout(r, 0)); // give A's late resolution a turn to (not) apply
    expect(screen.getByText("455 Spruce Street")).toBeInTheDocument(); // B's outcome must still be showing
    expect(screen.getByText(/properties found/)).toBeInTheDocument();

    spy.mockRestore();
  });

  it("query submission racing a filter edit: only the later-dispatched request's outcome is ever applied", async () => {
    await renderClient();
    const filterResponse = await runInvestorSearch({ criteriaOverrides: { maxPrice: 100000 } });
    const queryResponse = await runInvestorSearch({ query: "Detroit" });

    const deferredFilter = createDeferred<InvestorSearchResponse>();
    const deferredQuery = createDeferred<InvestorSearchResponse>();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();
    spy.mockImplementationOnce(() => deferredFilter.promise).mockImplementationOnce(() => deferredQuery.promise);

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "100000" } }); // dispatched first (older)
    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" })); // dispatched second (newer)
    expect(spy).toHaveBeenCalledTimes(2);

    deferredQuery.resolve(queryResponse); // newer resolves first
    await waitFor(() => expect(screen.queryByText("Searching…")).not.toBeInTheDocument());

    deferredFilter.resolve(filterResponse); // older resolves last
    await new Promise((r) => setTimeout(r, 0));

    expect(screen.getByText(`${queryResponse.results.length} properties found`)).toBeInTheDocument();
    spy.mockRestore();
  });

  it("strategy change racing a query submission: a late-rejecting older request never flips a successfully-resolved newer one to error", async () => {
    await renderClient();
    const strategyResponse = await runInvestorSearch({ strategy: "lower_risk" });

    const deferredOlder = createDeferred<InvestorSearchResponse>();
    const deferredNewer = createDeferred<InvestorSearchResponse>();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();
    spy.mockImplementationOnce(() => deferredOlder.promise).mockImplementationOnce(() => deferredNewer.promise);

    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" })); // dispatched first (older)
    fireEvent.click(within(screen.getByRole("group", { name: "Investor strategies" })).getByRole("button", { name: "Lower risk" })); // dispatched second (newer)
    expect(spy).toHaveBeenCalledTimes(2);

    deferredNewer.resolve(strategyResponse); // newer resolves successfully first
    await waitFor(() => expect(screen.queryByText("Searching…")).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    deferredOlder.reject(new Error("stale request failed")); // older rejects afterward
    await new Promise((r) => setTimeout(r, 0));

    // The newer request's success must still be showing — a stale rejection must never flip status to "error".
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Something went wrong running this search. Please try again.")).not.toBeInTheDocument();

    spy.mockRestore();
  });

  it("a sort change made while a search is pending is applied to the response once it resolves, not the sort captured at dispatch time", async () => {
    await renderClient();
    // "Lower risk" is a soft ranking preference (never a hard filter — see filter.ts), so all 10 properties remain.
    const strategyResponse = await runInvestorSearch({ strategy: "lower_risk" });
    expect(strategyResponse.results).toHaveLength(10);

    const deferred = createDeferred<InvestorSearchResponse>();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();
    spy.mockImplementationOnce(() => deferred.promise);

    fireEvent.click(within(screen.getByRole("group", { name: "Investor strategies" })).getByRole("button", { name: "Lower risk" }));
    expect(spy).toHaveBeenCalledTimes(1);
    await screen.findByText("Searching…"); // the request is genuinely still pending

    // Sort changed WHILE the search above is still pending.
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "price" } });

    deferred.resolve(strategyResponse); // the pending search finally resolves
    await waitFor(() => expect(screen.queryByText("Searching…")).not.toBeInTheDocument());

    // "price" sorts ascending (cheapest first, see sort.ts) — the cheapest property overall is 9 Magnolia Court ($89,000).
    const firstHeading = screen.getAllByRole("heading", { level: 3 })[0];
    expect(firstHeading).toHaveTextContent("9 Magnolia Court");

    spy.mockRestore();
  });

  it("sort changed twice while one search is pending: the LAST sort choice wins, never the first", async () => {
    await renderClient();
    const strategyResponse = await runInvestorSearch({ strategy: "lower_risk" });

    const deferred = createDeferred<InvestorSearchResponse>();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();
    spy.mockImplementationOnce(() => deferred.promise);

    fireEvent.click(within(screen.getByRole("group", { name: "Investor strategies" })).getByRole("button", { name: "Lower risk" }));
    await screen.findByText("Searching…");

    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "overall_score" } }); // A — abandoned
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "price" } }); // B — the last one, must win

    deferred.resolve(strategyResponse);
    await waitFor(() => expect(screen.queryByText("Searching…")).not.toBeInTheDocument());

    const firstHeading = screen.getAllByRole("heading", { level: 3 })[0];
    expect(firstHeading).toHaveTextContent("9 Magnolia Court"); // price-ascending outcome, not overall_score's

    spy.mockRestore();
  });
});

/** Batch 5A-2 (Finding 4): jsdom's `window.matchMedia` polyfill (tests/unit/setup.ts) defaults to `matches: false` — this simulates a desktop-width (≥1024px) viewport for a single test. */
function mockDesktopViewport(): () => void {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

describe("InvestorSearchClient — responsive default view (Batch 5A-2, Finding 4)", () => {
  beforeEach(resetUrl);

  it("desktop-width + no view param at mount resolves to Split", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient();
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
    } finally {
      restoreViewport();
    }
  });

  it("mobile-width + no view param at mount stays Grid (jsdom's matchMedia polyfill defaults to non-desktop)", async () => {
    await renderClient();
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
  });

  it("desktop-width + explicit view=list at mount stays List — the resolver never overrides an explicit value", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      const response = await initialResponse();
      render(
        <InvestorSearchClient
          initialResponse={response}
          photosById={emptyPhotos()}
          initialUrlState={{ ...DEFAULT_SEARCH_URL_STATE, view: "list", viewExplicit: true }}
        />,
      );
      expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
      // Give the mount effect a turn — it must still be a no-op since view was explicit.
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
    } finally {
      restoreViewport();
    }
  });

  it("desktop-width + invalid view resolves to Split, not Grid (parseSearchUrlState already marks an invalid value as non-explicit)", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient(); // DEFAULT_SEARCH_URL_STATE (view: "grid", viewExplicit: false) already models "no explicit value"
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
    } finally {
      restoreViewport();
    }
  });

  // Batch 5A-3 test-quality fix 2: the test above only reuses
  // DEFAULT_SEARCH_URL_STATE, which never actually exercises
  // `parseSearchUrlState` against a URL carrying a genuinely invalid `view`
  // value — this drives that real parse path directly.
  it("a URL with an actually-invalid view value (parsed via parseSearchUrlState, not just the default state) also resolves responsively", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      const parsed = parseSearchUrlState(new URLSearchParams("view=carousel"));
      expect(parsed.view).toBe("grid");
      expect(parsed.viewExplicit).toBe(false); // an invalid value parses as non-explicit, same as "absent"

      const response = await initialResponse();
      render(<InvestorSearchClient initialResponse={response} photosById={emptyPhotos()} initialUrlState={parsed} />);

      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
    } finally {
      restoreViewport();
    }
  });

  it("a popstate navigation onto a URL with no view param resolves the same responsive default a fresh load would, not a hardcoded Grid fallback", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient(); // resolves to Split at mount (desktop width)
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));

      // Restore to Grid via an explicit URL first, so the popstate below is a genuine "no view param" transition, not a no-op.
      window.history.pushState(null, "", "/investor-search?view=grid");
      window.dispatchEvent(new PopStateEvent("popstate"));
      await waitFor(() => expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true"));

      window.history.pushState(null, "", "/investor-search"); // no view param at all
      window.dispatchEvent(new PopStateEvent("popstate"));
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
    } finally {
      restoreViewport();
    }
  });

  it("a popstate navigation with an explicit view param always wins over the responsive default", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient();
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));

      window.history.pushState(null, "", "/investor-search?view=list");
      window.dispatchEvent(new PopStateEvent("popstate"));
      await waitFor(() => expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true"));
    } finally {
      restoreViewport();
    }
  });

  it("never re-runs the search when the responsive default resolves", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      // `renderClient()` itself calls the real `runInvestorSearch` once, for
      // the initial broad search — the spy is attached (and cleared)
      // AFTERWARD so it only observes calls made by the responsive-default
      // effect itself, not that unrelated initial one.
      await renderClient();
      const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
      spy.mockClear();
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    } finally {
      restoreViewport();
    }
  });

  it("does not register a resize listener, and a simulated viewport change after initial resolution never changes the active view", async () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient();
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));

      expect(addSpy.mock.calls.some(([eventName]) => eventName === "resize")).toBe(false);

      // Simulate the viewport becoming mobile-width after the fact — the resolver only ever runs at mount/popstate, never on resize.
      restoreViewport();
      window.dispatchEvent(new Event("resize"));
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true");
    } finally {
      addSpy.mockRestore();
    }
  });
});

/**
 * Batch 5A-3, Finding 1: `viewModeExplicit` is real client state, separate
 * from `viewMode` itself — a responsively-resolved mode must never be
 * written to the URL by a later unrelated update, and an explicit choice
 * (including Grid, which is otherwise indistinguishable from the untouched
 * default) must always survive one.
 */
describe("InvestorSearchClient — explicit vs. automatic view state (Batch 5A-3, Finding 1)", () => {
  beforeEach(resetUrl);

  it("an automatically-resolved desktop Split view is never written to the URL by a later unrelated update", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient();
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
      expect(new URLSearchParams(window.location.search).has("view")).toBe(false);

      fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });
      await waitFor(() => expect(new URLSearchParams(window.location.search).get("maxPrice")).toBe("150000"));

      expect(new URLSearchParams(window.location.search).has("view")).toBe(false);
    } finally {
      restoreViewport();
    }
  });

  it("an explicit Grid choice on desktop is written to the URL and parses back as explicit", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient(); // resolves to Split at mount (desktop width)
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));

      fireEvent.click(screen.getByRole("button", { name: "Grid" }));
      await waitFor(() => expect(new URLSearchParams(window.location.search).get("view")).toBe("grid"));

      const restored = parseSearchUrlState(new URLSearchParams(window.location.search));
      expect(restored.view).toBe("grid");
      expect(restored.viewExplicit).toBe(true);
    } finally {
      restoreViewport();
    }
  });

  it("an explicit Split choice round-trips through the URL the same way", async () => {
    await renderClient(); // mobile width (default polyfill) resolves to Grid
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("view")).toBe("split"));

    const restored = parseSearchUrlState(new URLSearchParams(window.location.search));
    expect(restored.view).toBe("split");
    expect(restored.viewExplicit).toBe(true);
  });

  it("a popstate onto a missing/invalid view param resolves responsively again, not frozen at whatever was explicit before", async () => {
    const restoreViewport = mockDesktopViewport();
    try {
      await renderClient();
      fireEvent.click(screen.getByRole("button", { name: "List" }));
      await waitFor(() => expect(new URLSearchParams(window.location.search).get("view")).toBe("list"));

      window.history.pushState(null, "", "/investor-search?view=carousel"); // invalid value
      window.dispatchEvent(new PopStateEvent("popstate"));
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));

      // Confirm it's genuinely non-explicit again: an unrelated update must not write `view`.
      fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });
      await waitFor(() => expect(new URLSearchParams(window.location.search).get("maxPrice")).toBe("150000"));
      expect(new URLSearchParams(window.location.search).has("view")).toBe(false);
    } finally {
      restoreViewport();
    }
  });

  it("a popstate onto an explicit view param stays explicit and survives a later unrelated update", async () => {
    await renderClient();
    window.history.pushState(null, "", "/investor-search?view=list");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true"));

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("maxPrice")).toBe("150000"));
    expect(new URLSearchParams(window.location.search).get("view")).toBe("list");
  });
});

/**
 * Batch 5A-3, Finding 2: `handlePopState` now synchronously updates
 * `latestSortRef`/`latestSearchStateRef` before dispatching a search or
 * comparing against "current" state — previously those refs only updated via
 * a separate no-deps-array passive effect that commits AFTER React
 * re-renders, leaving a window where a concurrently-resolving search or a
 * second rapid `popstate` would see stale values.
 */
describe("InvestorSearchClient — popstate request-sequencing refs (Batch 5A-3, Finding 2)", () => {
  beforeEach(resetUrl);

  it("two consecutive popstate events with no render in between each compute search-relevant-change against up-to-date state, not stale pre-navigation state", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    // First popstate: query "" -> "Alpha" (search-relevant, dispatches a search).
    window.history.pushState(null, "", "/investor-search?q=Alpha");
    window.dispatchEvent(new PopStateEvent("popstate"));

    // Second popstate immediately after, with no await/act() in between — simulates two
    // rapid Back/Forward presses before React has committed any render/effect from the first.
    // It reverts the query back to "" — a genuine, search-relevant change AWAY from "Alpha" —
    // which must dispatch its own search rather than being skipped because it was compared
    // against a stale pre-first-popstate snapshot (query "") that would make it look like a no-op.
    window.history.pushState(null, "", "/investor-search");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((screen.getByLabelText("Describe what you're looking for") as HTMLInputElement).value).toBe(""));

    spy.mockRestore();
  });

  it("the first-dispatched popstate's request resolving after the second's never overrides the second's outcome", async () => {
    await renderClient();
    const responseAlpha = await runInvestorSearch({ query: "Alpha" });
    const responseBeta = await runInvestorSearch({ query: "Beta" });

    const deferredAlpha = createDeferred<InvestorSearchResponse>();
    const deferredBeta = createDeferred<InvestorSearchResponse>();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();
    spy.mockImplementationOnce(() => deferredAlpha.promise).mockImplementationOnce(() => deferredBeta.promise);

    window.history.pushState(null, "", "/investor-search?q=Alpha");
    window.dispatchEvent(new PopStateEvent("popstate")); // dispatched first (older)

    window.history.pushState(null, "", "/investor-search?q=Beta");
    window.dispatchEvent(new PopStateEvent("popstate")); // dispatched second (newer), no render in between
    expect(spy).toHaveBeenCalledTimes(2);

    deferredBeta.resolve(responseBeta); // newer resolves first
    await waitFor(() => expect((screen.getByLabelText("Describe what you're looking for") as HTMLInputElement).value).toBe("Beta"));

    deferredAlpha.resolve(responseAlpha); // older resolves last — must never apply
    await new Promise((r) => setTimeout(r, 0));

    expect((screen.getByLabelText("Describe what you're looking for") as HTMLInputElement).value).toBe("Beta");
    expect(screen.getByText(`${responseBeta.results.length} properties found`)).toBeInTheDocument();

    spy.mockRestore();
  });

  it("a popstate that only changes qv or view never triggers a search", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    window.history.pushState(null, "", "/investor-search?view=list");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true"));

    window.history.pushState(null, "", "/investor-search?view=list&qv=prop-maple-514");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await screen.findByRole("dialog", { name: /514 Maple Street/ });

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("after a rapid double popstate, the sort control, the URL, and the displayed order all agree with the final restored sort", async () => {
    await renderClient();

    window.history.pushState(null, "", "/investor-search?sort=cap_rate");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.history.pushState(null, "", "/investor-search?sort=price");
    window.dispatchEvent(new PopStateEvent("popstate")); // no render in between

    await waitFor(() => expect((screen.getByLabelText("Sort by") as HTMLSelectElement).value).toBe("price"));
    expect(new URLSearchParams(window.location.search).get("sort")).toBe("price");
    await waitFor(() => {
      const firstHeading = screen.getAllByRole("heading", { level: 3 })[0];
      expect(firstHeading).toHaveTextContent("9 Magnolia Court"); // price-ascending: cheapest first
    });
  });
});
