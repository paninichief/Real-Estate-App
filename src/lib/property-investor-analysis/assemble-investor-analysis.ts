import { getMockPropertyDataProvider } from "@/lib/property-data";
import { getMockInvestmentProfile } from "@/lib/investment-profile/fixtures";
import { getMockComparableSales } from "@/lib/comparable-sales/fixtures";
import { evaluateComparableSales } from "@/lib/comparable-sales/engine";
import { toFinancialEngineInputs } from "@/lib/investor-analysis/to-financial-engine-inputs";
import { calculateInvestorFinancials } from "@/lib/investor-analysis/calculate-investor-financials";
import { getScoringRubricSource, scoreProperty } from "@/lib/scoring";
import type { InvestorAnalysisAssemblyResult } from "@/types/property-investor-analysis";

export interface AssembleInvestorAnalysisOptions {
  /** Reference date passed through to the comps/scoring engines for deterministic tests — defaults to "now" in production, exactly like those engines' own default. */
  asOfDate?: Date;
}

/**
 * Milestone 4 Part 3, CP1. Assembles everything the Full Investor Analysis
 * page needs for ONE property — a deliberate sibling to
 * `searchInvestorProperties()` (`src/lib/investor-search/assemble.ts`), not a
 * shared refactor of it, mirroring its exact dependency order: property →
 * profile → mapped financial inputs/provenance → financial calculations →
 * comparable sales → scoring (comps must run before scoring, since scoring
 * reads `comps.confidence`/`comps.estimatedFairValue`). Never invents a
 * financial value, comp, or score of its own, and never fabricates or
 * default-substitutes a missing investment profile. No AI, no live API, no
 * Supabase, no network I/O anywhere in this call graph — `getMockPropertyDataProvider()`
 * only, the same forced-mock provider Investor Search uses, never the
 * environment-aware `getPropertyDataProvider()` the general property page
 * uses (so a "View Full Investor Analysis" link always shows the same data
 * the user just saw in Quick View, regardless of `PROPERTY_DATA_PROVIDER`).
 */
export async function assembleInvestorAnalysis(
  propertyId: string,
  options: AssembleInvestorAnalysisOptions = {},
): Promise<InvestorAnalysisAssemblyResult> {
  const provider = getMockPropertyDataProvider();
  const property = await provider.getById(propertyId);
  if (!property) {
    return { status: "property_not_found" };
  }

  const profile = getMockInvestmentProfile(property.id);
  if (!profile) {
    // The property itself is still returned so the route can render its real
    // address/status facts — never a fabricated or default-substituted
    // profile in its place.
    return { status: "analysis_unavailable", property };
  }

  const engineOptions = options.asOfDate ? { asOfDate: options.asOfDate } : {};

  const financialInputs = toFinancialEngineInputs(property, profile);
  const financials = calculateInvestorFinancials(property, profile);
  const comps = evaluateComparableSales(property, getMockComparableSales(property.id), engineOptions);
  const scoreReport = await scoreProperty(property, profile, financials, comps, {
    rubricSource: getScoringRubricSource(),
    ...engineOptions,
  });

  return {
    status: "ready",
    assembly: { property, profile, financialInputs, financials, comps, scoreReport },
  };
}
