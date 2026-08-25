import { getMockPropertyDataProvider } from "@/lib/property-data";
import { getMockInvestmentProfile } from "@/lib/investment-profile/fixtures";
import { getMockComparableSales } from "@/lib/comparable-sales/fixtures";
import { evaluateComparableSales } from "@/lib/comparable-sales/engine";
import { calculateInvestorFinancials, type InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";
import { scoreProperty } from "@/lib/scoring";
import type { NormalizedProperty } from "@/types/property";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import type { ComparableSalesResult } from "@/types/comparable-sale";
import type { PropertyScoreReport } from "@/types/scoring";

/** Not a test file itself (no `.test.ts` suffix) — shared helper for building real mock-fixture-backed contexts across the investor-search test suite. */

export const ASOF = new Date("2026-07-29T00:00:00.000Z");

export interface PropertyContext {
  property: NormalizedProperty;
  profile: PropertyInvestmentProfile;
  financials: InvestorFinancialCalculationResults;
  comps: ComparableSalesResult;
  scoreReport: PropertyScoreReport;
}

export async function buildPropertyContext(propertyId: string, asOfDate: Date = ASOF): Promise<PropertyContext> {
  const provider = getMockPropertyDataProvider();
  const property = await provider.getById(propertyId);
  if (!property) throw new Error(`test fixture not found: ${propertyId}`);

  const profile = getMockInvestmentProfile(propertyId);
  if (!profile) throw new Error(`test fixture profile not found: ${propertyId}`);

  const financials = calculateInvestorFinancials(property, profile);
  const comps = evaluateComparableSales(property, getMockComparableSales(propertyId), { asOfDate });
  const scoreReport = await scoreProperty(property, profile, financials, comps, { asOfDate });

  return { property, profile, financials, comps, scoreReport };
}
