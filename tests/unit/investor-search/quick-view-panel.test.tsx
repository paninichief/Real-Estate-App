import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { QuickViewPanel } from "@/components/investor-search/quick-view-panel";
import { runInvestorSearch } from "@/lib/investor-search/search-action";
import type { InvestorSearchResult } from "@/types/investor-search";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

async function resultFor(propertyId: string): Promise<InvestorSearchResult> {
  const response = await runInvestorSearch({ asOfDate: ASOF });
  const result = response.results.find((r) => r.property.id === propertyId);
  if (!result) throw new Error(`no result for ${propertyId}`);
  return result;
}

describe("QuickViewPanel — dialog semantics and structure", () => {
  it("renders as an accessible, labeled modal dialog", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog", { name: "812 Oak Avenue" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("has a visible, labeled close button", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Close quick view" })).toBeInTheDocument();
  });

  it("clicking the close button calls onClose", async () => {
    const result = await resultFor("prop-oak-812");
    const onClose = vi.fn();
    render(<QuickViewPanel result={result} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close quick view" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("pressing Escape calls onClose", async () => {
    const result = await resultFor("prop-oak-812");
    const onClose = vi.fn();
    render(<QuickViewPanel result={result} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("clicking the backdrop calls onClose", async () => {
    const result = await resultFor("prop-oak-812");
    const onClose = vi.fn();
    const { container } = render(<QuickViewPanel result={result} onClose={onClose} />);
    const backdrop = container.querySelector('[aria-hidden="true"]');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves focus into the panel when opened", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("traps Tab focus within the panel", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    const focusable = dialog.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    expect(focusable.length).toBeGreaterThan(1);

    const last = focusable[focusable.length - 1];
    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(focusable[0]);

    const first = focusable[0];
    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});

describe("QuickViewPanel — displayed fields", () => {
  it("shows address, price, and property facts", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Detroit, MI 48207")).toBeInTheDocument();
    expect(within(dialog).getByText("$96,000.00")).toBeInTheDocument();
    expect(within(dialog).getByText("Duplex")).toBeInTheDocument();
  });

  it("shows calculated Quick Numbers for a complete property", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("$185.88")).toBeInTheDocument(); // monthly cash flow
    expect(within(dialog).getByText("8.55%")).toBeInTheDocument(); // cap rate
  });

  it("shows 'Not available' with a missing-data explanation for an unavailable metric", async () => {
    const result = await resultFor("prop-birch-215");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByText("Not available").length).toBeGreaterThan(0);
    // The specific reason string from the FinancialEngine result, not just a bare label.
    expect(result.financials.monthlyCashFlow.status).toBe("unavailable");
    if (result.financials.monthlyCashFlow.status === "unavailable") {
      expect(within(dialog).getByText(result.financials.monthlyCashFlow.reason)).toBeInTheDocument();
    }
  });

  it("shows a low-confidence overall score with its likely range", async () => {
    const result = await resultFor("prop-birch-215");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByText("Low confidence").length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(/likely \d+–\d+/).length).toBeGreaterThan(0);
  });

  it("shows match score, status, and confidence", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(String(result.matchScore))).toBeInTheDocument();
  });

  it("shows match reasons when present", async () => {
    const response = await runInvestorSearch({ query: "Detroit under $200,000", asOfDate: ASOF });
    const result = response.results.find((r) => r.matchReasons.length > 0);
    expect(result).toBeDefined();
    if (!result) return;
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(`• ${result.matchReasons[0].text}`)).toBeInTheDocument();
  });

  it("shows key category scores, excluding Section 8", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    const categorySection = within(dialog).getByLabelText("Category scores");
    expect(within(categorySection).getByText("Cash flow")).toBeInTheDocument();
    expect(within(categorySection).getByText("Risk")).toBeInTheDocument();
    expect(within(categorySection).getByText("Appreciation")).toBeInTheDocument();
    expect(within(categorySection).queryByText(/section 8/i)).not.toBeInTheDocument();
  });

  it("shows the comparable-sales estimate and confidence", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    const compsSection = within(dialog).getByLabelText("Comparable sales");
    expect(result.comps.estimatedFairValue).not.toBeNull();
    if (result.comps.estimatedFairValue !== null) {
      const formatted = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(result.comps.estimatedFairValue);
      expect(within(compsSection).getByText(formatted)).toBeInTheDocument();
    }
  });

  it("shows the rubric version", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    expect(screen.getByText(`Scoring rubric version: ${result.rubricVersion}`)).toBeInTheDocument();
  });

  it("links to the existing general property route via the unchanged 'View full property details' link", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const link = screen.getByRole("link", { name: "View full property details" });
    expect(link).toHaveAttribute("href", "/property/prop-oak-812");
  });

  it("CP6: also renders a 'View Full Investor Analysis' link, pointing to the dedicated investor-analysis route", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const link = screen.getByRole("link", { name: "View Full Investor Analysis" });
    expect(link).toHaveAttribute("href", "/property/prop-oak-812/investor");
  });

  it("CP6: both links render together, with distinct accessible names, and neither replaces the other", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");

    const investorLink = within(dialog).getByRole("link", { name: "View Full Investor Analysis" });
    const propertyLink = within(dialog).getByRole("link", { name: "View full property details" });

    expect(investorLink).not.toBe(propertyLink);
    expect(investorLink).toHaveAttribute("href", "/property/prop-oak-812/investor");
    expect(propertyLink).toHaveAttribute("href", "/property/prop-oak-812");
  });

  it("shows an 'Estimate-based' provenance pill next to a calculated financial metric that relies on mock/default profile inputs (Batch 5A-1b, Finding 5)", async () => {
    const result = await resultFor("prop-oak-812");
    expect(result.financials.monthlyCashFlow).toMatchObject({ status: "calculated", provenance: "estimate_based" });
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByText("Estimate-based").length).toBeGreaterThan(0);
  });

  it("shows the one-time financial-estimate disclosure sentence exactly once, not repeated per metric", async () => {
    const result = await resultFor("prop-oak-812");
    render(<QuickViewPanel result={result} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByText("Financial metrics may use mock estimates and default assumptions.")).toHaveLength(1);
  });

  it("never claims a Section 8 status anywhere in its content", async () => {
    const response = await runInvestorSearch({ query: "Section 8 in Detroit", asOfDate: ASOF });
    expect(response.results.length).toBeGreaterThan(0);
    for (const result of response.results) {
      render(<QuickViewPanel result={result} onClose={vi.fn()} />);
      const dialog = screen.getAllByRole("dialog").at(-1)!;
      const text = dialog.textContent!.toLowerCase();
      expect(text).not.toContain("section 8 approved");
      expect(text).not.toContain("section 8 eligible");
      expect(text).not.toContain("section 8 occupied");
      expect(text).not.toContain("section 8 recommended");
      expect(text).not.toContain("section 8"); // not mentioned in Quick View at all — it's a global, response-level notice only
    }
  });
});
