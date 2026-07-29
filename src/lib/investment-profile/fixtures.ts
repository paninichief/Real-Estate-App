import type { InvestorAnalysisValue, PropertyInvestmentProfile } from "@/types/investment-profile";

/**
 * Deterministic development/test investor-analysis assumptions, one profile
 * per mock property in `src/lib/property-data/fixtures/properties.ts`. Every
 * value here is fabricated for Milestone 4 development — never a real
 * market-derived figure — and every field carries an honest status rather
 * than a silently-invented number.
 *
 * Status choices are deliberate, not uniform, per the Milestone 4 Part 1
 * scope: taxes and insurance may become real source-reported property facts
 * from a future authorized provider (see `condition`/`occupancyStatus` in
 * types/property.ts for the precedent), so this file does not encode a rule
 * that they can only ever be assumptions — it only reflects that no source
 * currently reports them, which is why they live here as "mock_estimate" /
 * "estimated" / "not_available" investor-analysis values today.
 *
 * Milestone 4 Part 2 Batch 1A (section B): four properties below
 * (`prop-maple-514`, `prop-oak-812`, `prop-poplar-77`, `prop-spruce-455`)
 * are deliberately made "complete" — every expense field the FinancialEngine
 * requires (`hoa`, `utilities`, taxes, insurance, maintenance) carries a
 * real, non-null value — so `calculateInvestorFinancials` can produce a
 * genuine "calculated" monthlyCashFlow/capRate/cashOnCashReturn for them.
 * Where a property genuinely has no HOA or no owner-paid utility cost, that
 * is recorded as an explicit `default_assumption` value of `0` with a
 * documenting note (see `zeroAssumption` below) — never a silent conversion
 * of a missing value into zero. `prop-cedar-340` and the remaining
 * properties are left exactly as they were: intentionally sparse, so the
 * "insufficient_data" path stays exercised too.
 */

function notAvailable<T>(): InvestorAnalysisValue<T> {
  return { value: null, status: "not_available" };
}

function insufficientData<T>(note: string): InvestorAnalysisValue<T> {
  return { value: null, status: "insufficient_data", note };
}

function mockEstimate<T>(value: T, note?: string): InvestorAnalysisValue<T> {
  return { value, status: "mock_estimate", note };
}

function estimated<T>(value: T, note?: string): InvestorAnalysisValue<T> {
  return { value, status: "estimated", note };
}

function defaultAssumption<T>(value: T, note?: string): InvestorAnalysisValue<T> {
  return { value, status: "default_assumption", note };
}

/** A `0` that is a documented, explicit mock assumption (e.g. "no HOA," "tenant pays utilities") — never a stand-in for a value that's actually unknown. Distinct from `notAvailable()`, which stays genuinely null. */
function zeroAssumption(note: string): InvestorAnalysisValue<number> {
  return defaultAssumption(0, note);
}

/** Standard financing defaults reused across most profiles — a generic investor assumption, not derived from any one property's facts. */
function standardFinancingAssumptions(): PropertyInvestmentProfile["financingAssumptions"] {
  return {
    downPaymentPercent: defaultAssumption(20, "Standard 20% down-payment default"),
    interestRatePercent: defaultAssumption(6.75, "Standard investor mortgage-rate default"),
    loanTermYears: defaultAssumption(30, "Standard 30-year term default"),
  };
}

const MAPLE_514_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-maple-514",
  expectedMonthlyRent: mockEstimate(1450, "Based on mock comparable rent data for this block"),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: mockEstimate(180),
  insuranceMonthly: mockEstimate(95),
  hoaMonthly: zeroAssumption("No HOA assumed — single-family home"),
  maintenanceReserveMonthly: defaultAssumption(150),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: zeroAssumption("Tenant-paid utilities assumed; no owner-paid utility cost modeled"),
  financingAssumptions: standardFinancingAssumptions(),
};

const OAK_812_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-oak-812",
  expectedMonthlyRent: mockEstimate(1200, "Blended estimate across both duplex units"),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: mockEstimate(95, "Off-market estimate based on comparable duplex assessments"),
  insuranceMonthly: mockEstimate(85),
  hoaMonthly: zeroAssumption("No HOA assumed — duplex, no association"),
  maintenanceReserveMonthly: defaultAssumption(120),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: mockEstimate(60, "Owner-paid common-area utilities, duplex"),
  financingAssumptions: standardFinancingAssumptions(),
};

const BIRCH_215_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-birch-215",
  expectedMonthlyRent: mockEstimate(1350),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: mockEstimate(210),
  insuranceMonthly: mockEstimate(70),
  hoaMonthly: mockEstimate(275, "Condo association fee"),
  maintenanceReserveMonthly: defaultAssumption(100),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: notAvailable(),
  financingAssumptions: standardFinancingAssumptions(),
};

const ELM_IL_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-elm-il",
  expectedMonthlyRent: estimated(1550, "Modeled on nearby Springfield, IL rental comps"),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: estimated(195, "Modeled on county-average effective tax rate"),
  insuranceMonthly: mockEstimate(90),
  hoaMonthly: notAvailable(),
  maintenanceReserveMonthly: defaultAssumption(140),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: notAvailable(),
  financingAssumptions: standardFinancingAssumptions(),
};

const ELM_MO_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-elm-mo",
  expectedMonthlyRent: mockEstimate(1300),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: mockEstimate(140),
  insuranceMonthly: notAvailable(),
  hoaMonthly: mockEstimate(60, "Small townhouse-association fee"),
  maintenanceReserveMonthly: defaultAssumption(110),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: notAvailable(),
  financingAssumptions: standardFinancingAssumptions(),
};

const POPLAR_77_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-poplar-77",
  expectedMonthlyRent: mockEstimate(3600, "Combined estimate across all four units"),
  vacancyRatePercent: defaultAssumption(6, "Slightly higher default for multi-unit turnover"),
  propertyTaxesMonthly: mockEstimate(260),
  insuranceMonthly: mockEstimate(160),
  hoaMonthly: zeroAssumption("No HOA assumed — fourplex, no shared association"),
  maintenanceReserveMonthly: defaultAssumption(300),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: mockEstimate(140, "Owner-paid common-area utilities, fourplex"),
  financingAssumptions: standardFinancingAssumptions(),
};

/**
 * No bedroom/bathroom/square-footage facts exist for this property at all
 * (see CEDAR_ROW_FIXTURE). Rent, taxes, insurance, and a maintenance reserve
 * cannot be responsibly estimated without knowing unit size, so those stay
 * "insufficient_data" rather than falling back to a guessed number. Only the
 * generic, property-independent defaults (vacancy rate, management fee,
 * financing terms) are populated.
 */
const CEDAR_340_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-cedar-340",
  expectedMonthlyRent: insufficientData("Unit size and count are not reported for this property"),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: insufficientData("No size/assessment basis to estimate from"),
  insuranceMonthly: insufficientData("No size basis to estimate from"),
  hoaMonthly: notAvailable(),
  maintenanceReserveMonthly: insufficientData("Cannot size a reserve without square footage"),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: notAvailable(),
  financingAssumptions: standardFinancingAssumptions(),
};

const WILLOW_1206_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-willow-1206",
  expectedMonthlyRent: mockEstimate(1700),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: mockEstimate(220),
  insuranceMonthly: mockEstimate(100),
  hoaMonthly: notAvailable(),
  maintenanceReserveMonthly: defaultAssumption(160),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: notAvailable(),
  financingAssumptions: standardFinancingAssumptions(),
};

const MAGNOLIA_9_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-magnolia-9",
  expectedMonthlyRent: mockEstimate(950),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: estimated(110, "Modeled on Cook County average effective tax rate"),
  insuranceMonthly: mockEstimate(55),
  hoaMonthly: mockEstimate(210, "Condo association fee"),
  maintenanceReserveMonthly: defaultAssumption(70),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: notAvailable(),
  financingAssumptions: standardFinancingAssumptions(),
};

const SPRUCE_455_PROFILE: PropertyInvestmentProfile = {
  propertyId: "prop-spruce-455",
  expectedMonthlyRent: mockEstimate(1250),
  vacancyRatePercent: defaultAssumption(5),
  propertyTaxesMonthly: mockEstimate(165),
  insuranceMonthly: mockEstimate(80),
  hoaMonthly: zeroAssumption("No HOA assumed — single-family home"),
  maintenanceReserveMonthly: defaultAssumption(130),
  managementFeePercent: defaultAssumption(8),
  utilitiesMonthly: zeroAssumption("Tenant-paid utilities assumed; no owner-paid utility cost modeled"),
  financingAssumptions: standardFinancingAssumptions(),
};

/** One entry per mock property id in PROPERTY_FIXTURES — see the matching test for the 1:1 coverage check. */
export const PROPERTY_INVESTMENT_PROFILES: PropertyInvestmentProfile[] = [
  MAPLE_514_PROFILE,
  OAK_812_PROFILE,
  BIRCH_215_PROFILE,
  ELM_IL_PROFILE,
  ELM_MO_PROFILE,
  POPLAR_77_PROFILE,
  CEDAR_340_PROFILE,
  WILLOW_1206_PROFILE,
  MAGNOLIA_9_PROFILE,
  SPRUCE_455_PROFILE,
];

/** Pure fixture lookup — no calculation, scoring, or business logic. */
export function getMockInvestmentProfile(propertyId: string): PropertyInvestmentProfile | null {
  return PROPERTY_INVESTMENT_PROFILES.find((profile) => profile.propertyId === propertyId) ?? null;
}
