import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CategoryScoreGrid } from "@/components/property-investor-analysis/category-score-grid";
import type { CategoryScoreResult, ScoreStatus, ScoringCategory } from "@/types/scoring";

function category(category: ScoringCategory, status: ScoreStatus, score: number | null, confidence: number | null = null): CategoryScoreResult {
  return { category, status, score, likelyRange: null, confidence, evidenceCoverage: null, reasoning: [], rubricVersion: "2026.07-v1" };
}

const ALL_SEVEN: CategoryScoreResult[] = [
  category("cash_flow", "scored", 80, 0.9),
  category("risk", "scored", 40, 0.8),
  category("appreciation", "scored", 60, 0.7),
  category("flip_potential", "low_confidence", 55, 0.4),
  category("beginner_suitability", "scored", 65, 0.85),
  category("balanced_deal_quality", "scored", 62, 0.85),
  category("section_8_suitability", "not_applicable", null, null),
];

describe("CategoryScoreGrid", () => {
  it("renders all 7 category labels, including Section 8 suitability (unlike Quick View's 6-category subset)", () => {
    render(<CategoryScoreGrid categories={ALL_SEVEN} />);

    for (const label of ["Cash flow", "Risk", "Appreciation", "Flip potential", "Beginner suitability", "Balanced deal quality", "Section 8 suitability"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("shows Section 8 suitability as Not applicable, never a fabricated score", () => {
    render(<CategoryScoreGrid categories={ALL_SEVEN} />);

    const row = screen.getByText("Section 8 suitability").closest("div")!;
    expect(row).toHaveTextContent("Not applicable");
  });

  it("shows a real score and its rubric version for a scored category", () => {
    render(<CategoryScoreGrid categories={ALL_SEVEN} />);

    const row = screen.getByText("Cash flow").closest("div")!;
    expect(row).toHaveTextContent("80");
    expect(row).toHaveTextContent("Rubric 2026.07-v1");
    expect(row).toHaveTextContent("Confidence 90%");
  });

  it("never renders a category's own weight or formula — only the already-computed score/status/reasoning", () => {
    render(<CategoryScoreGrid categories={ALL_SEVEN} />);
    expect(screen.queryByText(/weight|formula/i)).not.toBeInTheDocument();
  });
});
