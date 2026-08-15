import { describe, it, expect, vi, afterEach } from "vitest";
import { execSync } from "node:child_process";
import { render, screen, within } from "@testing-library/react";
import * as investmentProfileFixtures from "@/lib/investment-profile/fixtures";
import InvestorAnalysisPage from "@/app/property/[propertyId]/investor/page";

/** The exact 13 approved sections, in the approved order (Milestone 4 Part 3, CP5). */
const APPROVED_SECTION_ORDER: { id: string; label: string }[] = [
  { id: "financial-performance", label: "Financial Performance" },
  { id: "pricing-comparables", label: "Pricing and Comparable Sales" },
  { id: "risk-analysis", label: "Risk Analysis" },
  { id: "neighborhood-market", label: "Neighborhood and Market" },
  { id: "rental-leasing-outlook", label: "Rental and Leasing Outlook" },
  { id: "appreciation-resale", label: "Appreciation and Resale" },
  { id: "property-condition", label: "Property Condition" },
  { id: "renovation-analysis", label: "Renovation Analysis" },
  { id: "future-strategies", label: "Future Strategies" },
  { id: "section-8", label: "Section 8" },
  { id: "environmental-risk", label: "Environmental Risk" },
  { id: "data-sources", label: "Data Sources" },
  { id: "assumptions", label: "Assumptions" },
];

async function renderPage(propertyId: string) {
  const element = await InvestorAnalysisPage({ params: Promise.resolve({ propertyId }) });
  return render(element);
}

describe("InvestorAnalysisPage — property_not_found", () => {
  it("calls Next.js's real notFound() for an unknown property id", async () => {
    await expect(InvestorAnalysisPage({ params: Promise.resolve({ propertyId: "prop-does-not-exist" }) })).rejects.toThrow(
      /NEXT_HTTP_ERROR_FALLBACK;404/,
    );
  });
});

describe("InvestorAnalysisPage — analysis_unavailable", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the real property address and real listing status, plus the unavailable notice — never the full 13-section shell or fabricated score/financial content", async () => {
    vi.spyOn(investmentProfileFixtures, "getMockInvestmentProfile").mockReturnValue(null);

    await renderPage("prop-maple-514");

    // Real property facts, not a placeholder — CP7: the address is this route's page-level h1 in EVERY rendered
    // state, including this one (previously this branch had no h1 at all — a CP5 review finding, corrected here).
    expect(screen.getByRole("heading", { level: 1, name: "514 Maple Street, Detroit, MI 48214" })).toBeInTheDocument();
    expect(screen.getByText(/Listing status: Active listing/)).toBeInTheDocument();

    // The honest gap notice.
    expect(screen.getByRole("heading", { level: 2, name: "Investor Analysis unavailable" })).toBeInTheDocument();
    expect(screen.getByText(/investment-profile data required/)).toBeInTheDocument();

    // The full 13-section shell never renders — no section headings, no nav, no top summary/category grid content.
    for (const { label } of APPROVED_SECTION_ORDER) {
      expect(screen.queryByRole("heading", { name: label })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("navigation", { name: "Analysis sections" })).not.toBeInTheDocument();
    expect(screen.queryByText("Overall investor score")).not.toBeInTheDocument();
    expect(screen.queryByText("Category scores")).not.toBeInTheDocument();

    // Never implies the property itself is missing.
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();
  });
});

describe("InvestorAnalysisPage — ready", () => {
  it("renders the property address as the page h1, TopSummary, CategoryScoreGrid, and all 13 section headings exactly once each, in the approved order", async () => {
    await renderPage("prop-maple-514");

    expect(screen.getByRole("heading", { level: 1, name: "514 Maple Street, Detroit, MI 48214" })).toBeInTheDocument();

    // TopSummary content.
    expect(screen.getByText("Overall investor score")).toBeInTheDocument();
    // CategoryScoreGrid content (all 7 categories, including Section 8 suitability — scoped to the grid itself,
    // since TopSummary also has its own separate "Section 8 suitability" line).
    expect(screen.getByText("Category scores")).toBeInTheDocument();
    const categoryScoresRegion = screen.getByText("Category scores").closest("section")!;
    expect(within(categoryScoresRegion).getByText("Section 8 suitability")).toBeInTheDocument();

    // Exactly one h2 per approved section, each appearing exactly once, in the approved order. Each heading's
    // accessible name (its label) excludes the aria-hidden "+"/"−" collapse indicator span, so pull the label
    // span's own text rather than the heading's raw textContent (which would include that indicator).
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings).toHaveLength(APPROVED_SECTION_ORDER.length);
    const headingLabels = headings.map((h) => h.querySelector("button > span:first-child")?.textContent);
    expect(headingLabels).toEqual(APPROVED_SECTION_ORDER.map((s) => s.label));

    // Stable, unique ids — each heading's own id is `${sectionId}-heading`, unique across all 13.
    const headingIds = headings.map((h) => h.id);
    expect(new Set(headingIds).size).toBe(APPROVED_SECTION_ORDER.length);
    expect(headingIds).toEqual(APPROVED_SECTION_ORDER.map((s) => `${s.id}-heading`));
  });

  it("does not render the off-market banner for an active listing", async () => {
    await renderPage("prop-maple-514"); // active listing
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText(/Off-market property/)).not.toBeInTheDocument();
  });

  it("renders the off-market banner for an off-market property", async () => {
    await renderPage("prop-oak-812"); // off-market, has a price on record
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText(/Off-market property — not currently listed for sale/)).toBeInTheDocument();
  });
});

describe("InvestorAnalysisPage — single source of truth for isOffMarket", () => {
  it("the same route-level isOffMarket value drives TopSummary's price label, the Pricing/Comps price label, and the off-market banner together — never independently", async () => {
    const { container } = await renderPage("prop-oak-812"); // off-market

    // Banner present.
    expect(screen.getByRole("status")).toBeInTheDocument();

    // TopSummary's price line is labeled "Price on record", never "Asking price" — scoped to the top-summary
    // region since "Price on record"/"Asking price" also appears (hidden) in the Pricing/Comps section below.
    const topSummaryRegion = screen.getByRole("region", { name: "Top summary" });
    expect(within(topSummaryRegion).getByText("Price on record")).toBeInTheDocument();
    expect(within(topSummaryRegion).queryByText("Asking price")).not.toBeInTheDocument();

    // The Pricing and Comparable Sales section (collapsed by default) also carries "Price on record" in its
    // rendered-but-hidden content — confirms it received the exact same isOffMarket value, not a re-derived one.
    const pricingSection = within(container).getByRole("heading", { name: "Pricing and Comparable Sales" }).closest("section")!;
    expect(pricingSection).toHaveTextContent("Price on record");
    expect(pricingSection).not.toHaveTextContent("Asking price");
  });

  it("for an active listing, both TopSummary and Pricing/Comps agree on 'Asking price', and no off-market banner renders", async () => {
    const { container } = await renderPage("prop-maple-514"); // active

    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const topSummaryRegion = screen.getByLabelText("Top summary");
    expect(within(topSummaryRegion).getByText("Asking price")).toBeInTheDocument();
    expect(within(topSummaryRegion).queryByText("Price on record")).not.toBeInTheDocument();

    const pricingSection = within(container).getByRole("heading", { name: "Pricing and Comparable Sales" }).closest("section")!;
    expect(pricingSection).toHaveTextContent("Asking price");
    expect(pricingSection).not.toHaveTextContent("Price on record");
  });
});

describe("InvestorAnalysisPage — existing route protection", () => {
  it("src/app/property/[propertyId]/page.tsx has no diff against the committed version", () => {
    const diff = execSync('git diff --stat -- "src/app/property/[propertyId]/page.tsx"', {
      cwd: process.cwd(),
      encoding: "utf-8",
    });
    expect(diff.trim()).toBe("");
  });
});
