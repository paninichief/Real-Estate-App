import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

describe("InvestorSearchPage (Milestone 4 Part 2 Batch 2)", () => {
  it("shows the mock property inventory via a broad search on first load, without requiring the user to search first", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage();
    render(element);

    expect(screen.getByText("10 properties found")).toBeInTheDocument();
    expect(screen.getByText("514 Maple Street")).toBeInTheDocument();
    expect(screen.getByText("340 Cedar Row")).toBeInTheDocument();
  });

  it("clearly discloses that results are mock/demo data, never implying live listings", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage();
    render(element);

    const disclosure = screen.getByText(/mock demo property inventory/i);
    expect(disclosure).toBeInTheDocument();
    expect(disclosure.textContent?.toLowerCase()).toContain("not live listings");
  });

  it("renders a clear page title and a beginner-friendly explanation", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage();
    render(element);

    expect(screen.getByRole("heading", { level: 1, name: "Investor Search" })).toBeInTheDocument();
    expect(screen.getByText(/describe the kind of investment property/i)).toBeInTheDocument();
  });

  it("presents the search box, strategy quick-selects, filters, sort, and view controls all on first load", async () => {
    const { default: InvestorSearchPage } = await import("@/app/investor-search/page");
    const element = await InvestorSearchPage();
    render(element);

    expect(screen.getByRole("search", { name: "Investor property search" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Investor strategies" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filters" })).toBeInTheDocument();
    expect(screen.getByLabelText("Sort by")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Result view" })).toBeInTheDocument();
  });
});
