import { describe, it, expect } from "vitest";
import { CODE_DEFAULT_RUBRIC, CodeDefaultRubricSource, SCORING_RUBRIC_VERSION } from "@/lib/scoring/rubric";
import type { ScoringCategory } from "@/types/scoring";

const ALL_CATEGORIES: ScoringCategory[] = [
  "cash_flow",
  "risk",
  "appreciation",
  "flip_potential",
  "beginner_suitability",
  "balanced_deal_quality",
  "section_8_suitability",
];

describe("CODE_DEFAULT_RUBRIC", () => {
  it("has the documented version string", () => {
    expect(CODE_DEFAULT_RUBRIC.version).toBe("2026.07-v1");
    expect(SCORING_RUBRIC_VERSION).toBe("2026.07-v1");
  });

  it("lists every scoring category exactly once", () => {
    const categories = CODE_DEFAULT_RUBRIC.categories.map((c) => c.category);
    expect(new Set(categories).size).toBe(categories.length);
    for (const category of ALL_CATEGORIES) {
      expect(categories).toContain(category);
    }
  });

  it("the four combinable categories' overall weights sum to exactly 1.0 (Batch 4A)", () => {
    const COMBINABLE: ScoringCategory[] = ["cash_flow", "risk", "appreciation", "flip_potential"];
    const combinableWeight = CODE_DEFAULT_RUBRIC.categories
      .filter((c) => COMBINABLE.includes(c.category))
      .reduce((sum, c) => sum + c.weightInOverall, 0);
    expect(combinableWeight).toBeCloseTo(1.0, 10);
  });

  it("has the exact Batch 4A overall weights", () => {
    const weightOf = (category: ScoringCategory) =>
      CODE_DEFAULT_RUBRIC.categories.find((c) => c.category === category)?.weightInOverall;
    expect(weightOf("cash_flow")).toBe(0.35);
    expect(weightOf("risk")).toBe(0.3);
    expect(weightOf("appreciation")).toBe(0.2);
    expect(weightOf("flip_potential")).toBe(0.15);
  });

  it("section_8_suitability carries zero weight in the overall score", () => {
    const section8 = CODE_DEFAULT_RUBRIC.categories.find((c) => c.category === "section_8_suitability");
    expect(section8?.weightInOverall).toBe(0);
  });

  it("beginner_suitability and balanced_deal_quality carry zero weight in the overall score (Batch 4A — standalone only)", () => {
    const beginner = CODE_DEFAULT_RUBRIC.categories.find((c) => c.category === "beginner_suitability");
    const balanced = CODE_DEFAULT_RUBRIC.categories.find((c) => c.category === "balanced_deal_quality");
    expect(beginner?.weightInOverall).toBe(0);
    expect(balanced?.weightInOverall).toBe(0);
  });
});

describe("CodeDefaultRubricSource", () => {
  it("resolves to CODE_DEFAULT_RUBRIC", async () => {
    const source = new CodeDefaultRubricSource();
    const rubric = await source.getActiveRubric();
    expect(rubric).toEqual(CODE_DEFAULT_RUBRIC);
  });

  it("is deterministic across repeated calls", async () => {
    const source = new CodeDefaultRubricSource();
    const first = await source.getActiveRubric();
    const second = await source.getActiveRubric();
    expect(first).toEqual(second);
  });
});
