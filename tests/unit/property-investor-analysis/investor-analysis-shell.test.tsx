import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { InvestorAnalysisShell, type AnalysisSectionDefinition } from "@/components/property-investor-analysis/investor-analysis-shell";

/**
 * jsdom implements neither `scrollIntoView` (this codebase's established
 * workaround elsewhere is optional-chaining the call, e.g.
 * investor-search-client.tsx's Split-view scroll effect) — stubbing it here
 * lets these tests assert it was actually called, not just that it didn't crash.
 */
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

function twoSections(): AnalysisSectionDefinition[] {
  return [
    { id: "section-a", label: "Section A", content: <p>Content A</p> },
    { id: "section-b", label: "Section B", content: <p>Content B</p> },
  ];
}

/** The desktop `<nav>`'s button for a section — distinct from `SectionShell`'s own toggle button, which shares the same accessible name. */
function navButton(name: string): HTMLElement {
  return within(screen.getByRole("navigation", { name: "Analysis sections" })).getByRole("button", { name });
}

/** `SectionShell`'s own disclosure toggle button — distinct from the desktop nav button of the same name. */
function sectionToggle(name: string): HTMLElement {
  const heading = screen.getByRole("heading", { level: 2, name });
  return within(heading.closest("section")!).getByRole("button", { name });
}

describe("InvestorAnalysisShell — desktop navigation", () => {
  it('the currently active item has aria-current="true", and no other item does', async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);

    const buttonA = navButton("Section A");
    const buttonB = navButton("Section B");
    expect(buttonA).not.toHaveAttribute("aria-current");
    expect(buttonB).not.toHaveAttribute("aria-current");

    fireEvent.click(buttonA);
    await waitFor(() => expect(buttonA).toHaveAttribute("aria-current", "true"));
    expect(buttonB).not.toHaveAttribute("aria-current");
  });

  it("clicking a collapsed section marks it active, expands it, scrolls to its heading, and focuses its heading", async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);

    const toggleA = sectionToggle("Section A");
    expect(toggleA).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(navButton("Section A"));

    await waitFor(() => expect(toggleA).toHaveAttribute("aria-expanded", "true"));
    const headingA = screen.getByRole("heading", { level: 2, name: "Section A" });
    await waitFor(() => expect(document.activeElement).toBe(headingA));
    expect(headingA.scrollIntoView).toHaveBeenCalled();
  });

  it("clicking an already-expanded section still scrolls and focuses it", async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);
    const headingA = screen.getByRole("heading", { level: 2, name: "Section A" });

    fireEvent.click(navButton("Section A"));
    await waitFor(() => expect(document.activeElement).toBe(headingA));

    // Move focus elsewhere, then re-select the SAME already-expanded section.
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.focus();
    (headingA.scrollIntoView as ReturnType<typeof vi.fn>).mockClear();

    fireEvent.click(navButton("Section A"));

    await waitFor(() => expect(document.activeElement).toBe(headingA));
    expect(headingA.scrollIntoView).toHaveBeenCalled();
    expect(sectionToggle("Section A")).toHaveAttribute("aria-expanded", "true"); // still expanded, never collapsed by re-selection
  });

  it("switching from section A to section B moves focus fully to B, not A", async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);
    const headingA = screen.getByRole("heading", { level: 2, name: "Section A" });
    const headingB = screen.getByRole("heading", { level: 2, name: "Section B" });

    fireEvent.click(navButton("Section A"));
    await waitFor(() => expect(document.activeElement).toBe(headingA));

    fireEvent.click(navButton("Section B"));
    await waitFor(() => expect(document.activeElement).toBe(headingB));
    expect(document.activeElement).not.toBe(headingA);
  });
});

describe("InvestorAnalysisShell — mobile section selector", () => {
  it("uses the exact same section ids and labels as the desktop nav", () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);

    const select = screen.getByLabelText("Jump to section") as HTMLSelectElement;
    // A disabled "Select a section" placeholder option is present too (activeSectionId starts null) — excluded here since it isn't one of the real sections.
    const realOptions = Array.from(select.options).filter((option) => option.value !== "");
    expect(realOptions.map((option) => option.value)).toEqual(["section-a", "section-b"]);
    expect(realOptions.map((option) => option.textContent)).toEqual(["Section A", "Section B"]);
  });

  it("selecting a section performs the exact same expand/scroll/focus behavior as the desktop nav", async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);
    const toggleA = sectionToggle("Section A");
    const headingA = screen.getByRole("heading", { level: 2, name: "Section A" });
    const select = screen.getByLabelText("Jump to section");

    fireEvent.change(select, { target: { value: "section-a" } });

    await waitFor(() => expect(toggleA).toHaveAttribute("aria-expanded", "true"));
    await waitFor(() => expect(document.activeElement).toBe(headingA));
    expect(headingA.scrollIntoView).toHaveBeenCalled();
    expect((select as HTMLSelectElement).value).toBe("section-a"); // reflects the same activeSectionId the nav button's aria-current reflects
  });

  it("no separate/inconsistent navigation logic exists — selecting via the mobile selector updates aria-current on the desktop nav's matching item too", async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);
    const select = screen.getByLabelText("Jump to section");
    const buttonB = navButton("Section B");

    fireEvent.change(select, { target: { value: "section-b" } });

    await waitFor(() => expect(buttonB).toHaveAttribute("aria-current", "true"));
  });
});

describe("InvestorAnalysisShell — focus safety", () => {
  it("never focuses hidden/collapsed content — the heading is only focused once its section is expanded", async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);
    const contentA = screen.getByText("Content A").closest("div")!;
    expect(contentA).not.toBeVisible(); // collapsed at mount

    fireEvent.click(navButton("Section A"));

    const headingA = screen.getByRole("heading", { level: 2, name: "Section A" });
    await waitFor(() => expect(document.activeElement).toBe(headingA));
    // By the time focus actually landed, the section it belongs to was already expanded/visible.
    expect(contentA).toBeVisible();
  });

  it("aria-current and aria-expanded remain synchronized through several selections", async () => {
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={twoSections()} />);
    const navA = navButton("Section A");
    const navB = navButton("Section B");
    const toggleA = sectionToggle("Section A");
    const toggleB = sectionToggle("Section B");

    fireEvent.click(navA);
    await waitFor(() => expect(navA).toHaveAttribute("aria-current", "true"));
    expect(toggleA).toHaveAttribute("aria-expanded", "true");
    expect(navB).not.toHaveAttribute("aria-current");

    fireEvent.click(navB);
    await waitFor(() => expect(navB).toHaveAttribute("aria-current", "true"));
    expect(toggleB).toHaveAttribute("aria-expanded", "true");
    expect(navA).not.toHaveAttribute("aria-current");
    // A was expanded by an earlier selection and is never auto-collapsed — not an exclusive accordion.
    expect(toggleA).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(navA);
    await waitFor(() => expect(navA).toHaveAttribute("aria-current", "true"));
    expect(navB).not.toHaveAttribute("aria-current");
  });
});

describe("InvestorAnalysisShell — shell boundary", () => {
  it("renders header content, off-market banner, and top summary exactly as supplied, without importing/computing any of it itself", () => {
    render(
      <InvestorAnalysisShell
        headerContent={<h1>123 Test St</h1>}
        offMarketBanner={<div role="status">Off-market</div>}
        topSummary={<p>Top summary content</p>}
        sections={twoSections()}
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "123 Test St" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Off-market");
    expect(screen.getByText("Top summary content")).toBeInTheDocument();
  });

  it("honors a section's initialExpanded flag", () => {
    const sections: AnalysisSectionDefinition[] = [
      { id: "section-a", label: "Section A", content: <p>Content A</p>, initialExpanded: true },
      { id: "section-b", label: "Section B", content: <p>Content B</p> },
    ];
    render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={sections} />);

    expect(sectionToggle("Section A")).toHaveAttribute("aria-expanded", "true");
    expect(sectionToggle("Section B")).toHaveAttribute("aria-expanded", "false");
  });
});

describe("InvestorAnalysisShell — CP7: many-section ID uniqueness (test-coverage cleanup)", () => {
  it("renders all 13 real Full Investor Analysis section ids as SectionShell instances with unique heading and content element ids", () => {
    // The exact 13 approved section ids (Milestone 4 Part 3 CP5), constructed here synthetically — isolated from
    // any real assembled data — to empirically prove SectionShell's deterministic `${id}-heading`/`${id}-content`
    // ID derivation never collides at the real, full 13-section count (CP3 review's own flagged coverage gap).
    const thirteenIds = [
      "financial-performance",
      "pricing-comparables",
      "risk-analysis",
      "neighborhood-market",
      "rental-leasing-outlook",
      "appreciation-resale",
      "property-condition",
      "renovation-analysis",
      "future-strategies",
      "section-8",
      "environmental-risk",
      "data-sources",
      "assumptions",
    ];
    const sections: AnalysisSectionDefinition[] = thirteenIds.map((id) => ({
      id,
      label: id,
      content: <p>{`content for ${id}`}</p>,
    }));

    const { container } = render(<InvestorAnalysisShell topSummary={<p>Top summary</p>} sections={sections} />);

    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings).toHaveLength(13);
    const headingIds = headings.map((h) => h.id);
    expect(new Set(headingIds).size).toBe(13); // no collision
    expect(headingIds).toEqual(thirteenIds.map((id) => `${id}-heading`));

    // The content regions (siblings of each heading's <section>) are equally unique, and each `aria-controls`
    // correctly points to its own section's real content id — not a shared or colliding one.
    const contentDivs = Array.from(container.querySelectorAll<HTMLElement>("section > div[id]"));
    expect(contentDivs).toHaveLength(13);
    const contentIds = contentDivs.map((d) => d.id);
    expect(new Set(contentIds).size).toBe(13);
    expect(contentIds).toEqual(thirteenIds.map((id) => `${id}-content`));

    thirteenIds.forEach((id) => {
      const button = within(screen.getByRole("heading", { level: 2, name: id })).getByRole("button");
      expect(button).toHaveAttribute("aria-controls", `${id}-content`);
    });
  });
});
