import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// The rendered client component reads `usePathname()`, which has no real
// App Router context in this unit test — see investor-search-client.test.tsx.
vi.mock("next/navigation", () => ({ usePathname: () => "/investor-search" }));

describe("InvestorSearchPage (Milestone 4 Part 2 Batch 2)", () => {
  it("shows the mock property inventory via a broad search on first load, without requiring the user to search first", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({}) });
    render(element);

    expect(screen.getByText("10 properties found")).toBeInTheDocument();
    expect(screen.getByText("514 Maple Street")).toBeInTheDocument();
    expect(screen.getByText("340 Cedar Row")).toBeInTheDocument();
  });

  it("clearly discloses that results are mock/demo data, never implying live listings", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({}) });
    render(element);

    const disclosure = screen.getByText(/mock demo property inventory/i);
    expect(disclosure).toBeInTheDocument();
    expect(disclosure.textContent?.toLowerCase()).toContain("not live listings");
  });

  it("renders a clear page title and a beginner-friendly explanation", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({}) });
    render(element);

    expect(screen.getByRole("heading", { level: 1, name: "Investor Search" })).toBeInTheDocument();
    expect(screen.getByText(/describe the kind of investment property/i)).toBeInTheDocument();
  });

  it("presents the search box, strategy quick-selects, filters, sort, and view controls all on first load", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({}) });
    render(element);

    expect(screen.getByRole("search", { name: "Investor property search" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Investor strategies" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filters" })).toBeInTheDocument();
    expect(screen.getByLabelText("Sort by")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Result view" })).toBeInTheDocument();
  });
});

describe("InvestorSearchPage — restoring state from searchParams (Batch 3 section C)", () => {
  it("runs the server-side search using a restored query and filter, not a broad search", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({
      searchParams: Promise.resolve({ q: "Detroit under $150,000", maxPrice: "150000" }),
    });
    render(element);

    expect(screen.queryByText("10 properties found")).not.toBeInTheDocument();
    expect(screen.queryByText("1206 Willow Bend")).not.toBeInTheDocument(); // $215,000, excluded by the restored filter
  });

  it("restores the written query into the search field for display", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({ q: "Detroit rentals" }) });
    render(element);

    expect((screen.getByLabelText("Describe what you're looking for") as HTMLInputElement).value).toBe("Detroit rentals");
  });

  it("restores sort and view mode from valid searchParams", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({ sort: "price", view: "list" }) });
    render(element);

    expect((screen.getByLabelText("Sort by") as HTMLSelectElement).value).toBe("price");
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
  });

  it("restores the selected strategy from a valid searchParams value", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({ strategy: "lower_risk" }) });
    render(element);

    expect(screen.getByRole("button", { name: "Lower risk" })).toHaveAttribute("aria-pressed", "true");
  });

  it("reopens Quick View for a qv param that matches a restored result", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({ searchParams: Promise.resolve({ qv: "prop-oak-812" }) });
    render(element);

    expect(await screen.findByRole("dialog", { name: /812 Oak Avenue/ })).toBeInTheDocument();
  });

  it("safely falls back to defaults for invalid searchParams values, rather than crashing", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage({
      searchParams: Promise.resolve({ sort: "bogus", strategy: "not_real", view: "weird", minPrice: "abc" }),
    });
    render(element);

    expect((screen.getByLabelText("Sort by") as HTMLSelectElement).value).toBe("best_match");
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    expect((screen.getByLabelText("Minimum price ($)") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("10 properties found")).toBeInTheDocument(); // unaffected broad search, no crash
  });
});
