import type { NormalizedProperty, PropertyType } from "@/types/property";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import type { ComparableSalesResult } from "@/types/comparable-sale";
import type { PropertyScoreReport, ScoringCategory } from "@/types/scoring";
import type { InvestorFinancialCalculationResults } from "@/lib/investor-analysis/calculate-investor-financials";
import type { CriterionEvaluation, InvestorSearchCriteria } from "@/types/investor-search";

/**
 * Deterministic per-property criterion evaluation
 * (IMPLEMENTATION_PLAN.md Milestone 4 Part 2 Batch 1). Every hard filter
 * follows one rule: a property CANNOT satisfy a hard filter when the
 * required metric is unavailable for it — missing data means exclusion,
 * never a silent pass or a fabricated zero. Soft/preference criteria never
 * exclude; they only inform ranking (see match-score.ts), and only when the
 * relevant scoring category itself has a real score.
 *
 * `comps` and `profile` are accepted for symmetry with the rest of the
 * assembly pipeline even though this module doesn't currently read every
 * field of them directly — evaluation logic here only reads what each
 * criterion actually needs, per property fact or FinancialEngine output.
 */

/**
 * `NormalizedProperty` has no direct "unit count" fact — only `propertyType`.
 * Mapping a launch-supported type to its unit count (single_family/condo/
 * townhouse = 1, duplex = 2, triplex = 3, fourplex = 4) is a direct,
 * unambiguous definitional mapping, not an invention — the same mapping the
 * parser uses in the opposite direction (parser.ts's `PROPERTY_TYPE_PATTERNS`).
 * "unknown" has no defined unit count and returns `null`.
 */
const UNIT_COUNT_BY_PROPERTY_TYPE: Partial<Record<PropertyType, number>> = {
  single_family: 1,
  condo: 1,
  townhouse: 1,
  duplex: 2,
  triplex: 3,
  fourplex: 4,
};

function inferUnitCount(propertyType: PropertyType | null): number | null {
  if (propertyType === null) return null;
  return UNIT_COUNT_BY_PROPERTY_TYPE[propertyType] ?? null;
}

export interface CriterionEvaluationResult {
  passesHardFilters: boolean;
  applied: CriterionEvaluation[];
  unavailable: CriterionEvaluation[];
  unsupported: CriterionEvaluation[];
}

/**
 * Evaluates every criterion in `criteria` against one property's assembled
 * data. Does not throw; a property with completely missing data simply
 * fails every hard filter it's asked to satisfy (see `passesHardFilters`).
 */
export function evaluateCriteriaForProperty(
  property: NormalizedProperty,
  _profile: PropertyInvestmentProfile,
  financials: InvestorFinancialCalculationResults,
  _comps: ComparableSalesResult,
  scoreReport: PropertyScoreReport,
  criteria: InvestorSearchCriteria,
): CriterionEvaluationResult {
  const applied: CriterionEvaluation[] = [];
  const unavailable: CriterionEvaluation[] = [];
  const unsupported: CriterionEvaluation[] = [];
  let passesHardFilters = true;

  function hardFilter(key: string, available: boolean, matched: boolean, unavailableDetail: string) {
    if (!available) {
      unavailable.push({ key, status: "unavailable_for_property", detail: unavailableDetail });
      passesHardFilters = false;
      return;
    }
    applied.push(matched ? { key, status: "applied" } : { key, status: "applied", detail: "did not match" });
    if (!matched) passesHardFilters = false;
  }

  function categoryScore(category: ScoringCategory): number | null {
    return scoreReport.categories.find((c) => c.category === category)?.score ?? null;
  }

  function softPreference(key: string, active: boolean, relatedCategoryScore: number | null) {
    if (!active) return;
    if (relatedCategoryScore === null) {
      unavailable.push({
        key,
        status: "unavailable_for_property",
        detail: "The related score is insufficient_data for this property — this preference could not be applied to ranking.",
      });
    } else {
      applied.push({ key, status: "applied" });
    }
  }

  // --- Hard filters ---------------------------------------------------

  if (criteria.location?.detroit) {
    const address = property.address.value;
    const available = address !== null;
    const matched = available && address!.state?.toUpperCase() === "MI" && address!.city?.toLowerCase() === "detroit";
    hardFilter("location", available, matched, "Address is not available for this property.");
  }

  if (criteria.maxPrice !== undefined) {
    const price = property.price.value;
    hardFilter("maxPrice", price !== null, price !== null && price <= criteria.maxPrice, "Price is not available for this property.");
  }

  if (criteria.minPrice !== undefined) {
    const price = property.price.value;
    hardFilter("minPrice", price !== null, price !== null && price >= criteria.minPrice, "Price is not available for this property.");
  }

  // Bedrooms/bathrooms are treated as a MINIMUM ("3 bedroom" = "at least 3") — documented choice, matching common real-estate search UX.
  if (criteria.bedrooms !== undefined) {
    const value = property.bedrooms.value;
    hardFilter("bedrooms", value !== null, value !== null && value >= criteria.bedrooms, "Bedroom count is not available for this property.");
  }

  if (criteria.bathrooms !== undefined) {
    const value = property.bathrooms.value;
    hardFilter("bathrooms", value !== null, value !== null && value >= criteria.bathrooms, "Bathroom count is not available for this property.");
  }

  if (criteria.propertyType !== undefined) {
    const value = property.propertyType.value;
    hardFilter("propertyType", value !== null, value === criteria.propertyType, "Property type is not available for this property.");
  }

  if (criteria.unitCount !== undefined) {
    const inferred = inferUnitCount(property.propertyType.value);
    hardFilter(
      "unitCount",
      inferred !== null,
      inferred === criteria.unitCount,
      "Unit count cannot be determined for this property (property type not reported or not mappable to a unit count).",
    );
  }

  if (criteria.multifamily || criteria.multifamilyOnly) {
    const inferred = inferUnitCount(property.propertyType.value);
    hardFilter(
      "multifamily",
      inferred !== null,
      inferred !== null && inferred >= 2,
      "Unit count cannot be determined for this property (property type not reported or not mappable to a unit count).",
    );
  }

  if (criteria.occupancy !== undefined) {
    const value = property.occupancyStatus?.value ?? null;
    hardFilter(
      "occupancy",
      value !== null,
      value === criteria.occupancy,
      "Occupancy status is not confirmed for this property.",
    );
  }

  if (criteria.minMonthlyCashFlow !== undefined) {
    const metric = financials.monthlyCashFlow;
    hardFilter(
      "minMonthlyCashFlow",
      metric.status === "calculated",
      metric.status === "calculated" && metric.value >= criteria.minMonthlyCashFlow,
      "Monthly cash flow could not be calculated for this property.",
    );
  }

  if (criteria.minCapRatePercent !== undefined) {
    const metric = financials.capRate;
    const thresholdDecimal = criteria.minCapRatePercent / 100;
    hardFilter(
      "minCapRatePercent",
      metric.status === "calculated",
      metric.status === "calculated" && metric.value >= thresholdDecimal,
      "Cap rate could not be calculated for this property.",
    );
  }

  if (criteria.minCashOnCashReturnPercent !== undefined) {
    const metric = financials.cashOnCashReturn;
    const thresholdDecimal = criteria.minCashOnCashReturnPercent / 100;
    hardFilter(
      "minCashOnCashReturnPercent",
      metric.status === "calculated",
      metric.status === "calculated" && metric.value >= thresholdDecimal,
      "Cash-on-cash return could not be calculated for this property.",
    );
  }

  if (criteria.minInvestorScore !== undefined) {
    const overall = scoreReport.overall;
    hardFilter(
      "minInvestorScore",
      overall.score !== null,
      overall.score !== null && overall.score >= criteria.minInvestorScore,
      "Overall investor score is insufficient_data for this property.",
    );
  }

  // --- Soft/preference criteria (never exclude; only inform ranking) --

  softPreference("positiveCashFlow", !!criteria.positiveCashFlow, categoryScore("cash_flow"));
  softPreference("lowerRisk", !!criteria.lowerRisk, categoryScore("risk"));
  softPreference("appreciationFocus", !!criteria.appreciationFocus, categoryScore("appreciation"));
  softPreference("fixAndFlipFocus", !!criteria.fixAndFlipFocus, categoryScore("flip_potential"));
  softPreference("beginnerFriendly", !!criteria.beginnerFriendly, categoryScore("beginner_suitability"));
  softPreference("longTermRental", !!criteria.longTermRental, categoryScore("cash_flow"));

  // --- Globally unsupported criteria (never per-property, always disclosed) ---

  if (criteria.minOccupancyPercent !== undefined) {
    unsupported.push({
      key: "minOccupancyPercent",
      status: "unsupported",
      detail:
        "DealFactor has no numeric occupancy-rate fact for any property in Milestone 4 — only a confirmed occupied/vacant status when available. This criterion cannot be verified for any property.",
    });
  }

  if (criteria.section8) {
    unsupported.push({
      key: "section8Verification",
      status: "unsupported",
      detail:
        "Real Section 8 verification and suitability analysis are not available until a later milestone. Section 8 intent is preserved but not verified for any property.",
    });
  }

  return { passesHardFilters, applied, unavailable, unsupported };
}
