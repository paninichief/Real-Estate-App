import type { FactStatus, NormalizedProperty } from "@/types/property";
import type { InvestorAnalysisValue, InvestorInputStatus, PropertyInvestmentProfile } from "@/types/investment-profile";
import { percentToAmount } from "@/lib/deal-analyzer/down-payment-input";

/**
 * Plain-number inputs for the Milestone 3 FinancialEngine
 * (`@/lib/financial-engine/formulas`), mapped from a property + investment
 * profile. `null` means "not usable" — either the underlying fact/estimate
 * itself is null, or it exists but its status means it must not be treated
 * as a confirmed-looking value (see `toFinancialEngineInputs`).
 */
export interface InvestorFinancialEngineInputs {
  totalAcquisitionCost: number | null;
  squareFootage: number | null;
  downPayment: number | null;
  /** Decimal (e.g. 0.0675), not a percentage. */
  interestRate: number | null;
  loanTermYears: number | null;
  monthlyRentalIncome: number | null;
  propertyTaxes: number | null;
  insurance: number | null;
  /** Dollar amount, converted from `managementFeePercent` — see `deriveMonthlyAmountFromRentPercent`. */
  propertyManagement: number | null;
  maintenanceReserve: number | null;
  hoa: number | null;
  /** Dollar amount, converted from `vacancyRatePercent` — see `deriveMonthlyAmountFromRentPercent`. */
  vacancyReserve: number | null;
  utilities: number | null;
}

/** A property fact's status, or an investor-analysis value's status — whichever kind of source produced a given mapped input. */
export type InvestorFinancialInputSourceStatus = FactStatus | InvestorInputStatus;

/**
 * Where each `InvestorFinancialEngineInputs` field came from, kept as a
 * fully separate structure from the plain numbers themselves — so a
 * "Confirmed" property fact and a "Mock estimate" investor assumption can
 * never be conflated once they're both just numbers going into the engine.
 */
export interface InvestorFinancialInputProvenance {
  totalAcquisitionCost: InvestorFinancialInputSourceStatus;
  squareFootage: InvestorFinancialInputSourceStatus;
  downPayment: InvestorFinancialInputSourceStatus;
  interestRate: InvestorFinancialInputSourceStatus;
  loanTermYears: InvestorFinancialInputSourceStatus;
  monthlyRentalIncome: InvestorFinancialInputSourceStatus;
  propertyTaxes: InvestorFinancialInputSourceStatus;
  insurance: InvestorFinancialInputSourceStatus;
  propertyManagement: InvestorFinancialInputSourceStatus;
  maintenanceReserve: InvestorFinancialInputSourceStatus;
  hoa: InvestorFinancialInputSourceStatus;
  vacancyReserve: InvestorFinancialInputSourceStatus;
  utilities: InvestorFinancialInputSourceStatus;
}

export interface FinancialEngineInputMapping {
  inputs: InvestorFinancialEngineInputs;
  provenance: InvestorFinancialInputProvenance;
}

/**
 * A monthly-rent-based expense (management fee, vacancy reserve) is stored
 * in `PropertyInvestmentProfile` as a PERCENT of rent, but the FinancialEngine
 * wants a dollar amount. This is pure unit conversion — `amount = rent *
 * (percent / 100)` — the same category of glue as
 * `down-payment-input.ts`'s `percentToAmount`, just against a different base
 * (monthly rent, not purchase price). It performs no financial calculation.
 */
function deriveMonthlyAmountFromRentPercent(
  rent: InvestorAnalysisValue<number>,
  percent: InvestorAnalysisValue<number>,
): { value: number | null; status: InvestorInputStatus } {
  const status = combineDerivedStatus(percent.status, rent.status);
  if (rent.value === null || percent.value === null) {
    return { value: null, status };
  }
  return { value: rent.value * (percent.value / 100), status };
}

/**
 * Batch 5A-3 corrective (Finding 3): a genuine "worst status wins" rank
 * comparison for combining two `InvestorInputStatus` values into one derived
 * status (management fee / vacancy reserve, both derived from rent × a
 * percentage). The previous version only special-cased the percentage side
 * being `"default_assumption"` and otherwise trusted the percentage's status
 * unconditionally — e.g. a `"user_input"` percentage paired with a
 * `"default_assumption"` (or even `"mock_estimate"`) rent silently reported
 * the derived amount as `"user_input"`, discarding the weaker rent status
 * entirely. `mock_estimate`/`default_assumption` are ranked as a tie (both
 * already roll up to the same "estimate-based" bucket downstream, in
 * `calculate-investor-financials.ts`), as are `not_available`/
 * `insufficient_data`. On an exact rank tie, `a` (the percentage's status)
 * is kept — deterministic, and unchanged from today's behavior for the
 * common case where both sides already agree.
 */
const INVESTOR_INPUT_STATUS_RANK: Record<InvestorInputStatus, number> = {
  user_input: 0,
  estimated: 1,
  mock_estimate: 2,
  default_assumption: 2,
  not_available: 3,
  insufficient_data: 3,
};

function combineDerivedStatus(a: InvestorInputStatus, b: InvestorInputStatus): InvestorInputStatus {
  return INVESTOR_INPUT_STATUS_RANK[b] > INVESTOR_INPUT_STATUS_RANK[a] ? b : a;
}

/**
 * Pure mapping from a property's confirmed/estimated facts and its investor
 * analysis assumptions into the FinancialEngine's plain-number input shape.
 * Performs NO financial calculation itself — the only arithmetic here is
 * unit conversion (percent-of-rent, percent-of-price), never a duplicate of
 * a FinancialEngine formula. A field is `null` whenever its source value is
 * null; nothing is ever defaulted to a confirmed-looking number.
 */
export function toFinancialEngineInputs(
  property: NormalizedProperty,
  profile: PropertyInvestmentProfile,
): FinancialEngineInputMapping {
  const downPaymentAmount = percentToAmount(
    property.price.value,
    profile.financingAssumptions.downPaymentPercent.value,
  );
  const propertyManagement = deriveMonthlyAmountFromRentPercent(
    profile.expectedMonthlyRent,
    profile.managementFeePercent,
  );
  const vacancyReserve = deriveMonthlyAmountFromRentPercent(profile.expectedMonthlyRent, profile.vacancyRatePercent);

  const inputs: InvestorFinancialEngineInputs = {
    totalAcquisitionCost: property.price.value,
    squareFootage: property.squareFootage.value,
    downPayment: downPaymentAmount,
    interestRate:
      profile.financingAssumptions.interestRatePercent.value !== null
        ? profile.financingAssumptions.interestRatePercent.value / 100
        : null,
    loanTermYears: profile.financingAssumptions.loanTermYears.value,
    monthlyRentalIncome: profile.expectedMonthlyRent.value,
    propertyTaxes: profile.propertyTaxesMonthly.value,
    insurance: profile.insuranceMonthly.value,
    propertyManagement: propertyManagement.value,
    maintenanceReserve: profile.maintenanceReserveMonthly.value,
    hoa: profile.hoaMonthly.value,
    vacancyReserve: vacancyReserve.value,
    utilities: profile.utilitiesMonthly.value,
  };

  const provenance: InvestorFinancialInputProvenance = {
    totalAcquisitionCost: property.price.provenance.status,
    squareFootage: property.squareFootage.provenance.status,
    downPayment: profile.financingAssumptions.downPaymentPercent.status,
    interestRate: profile.financingAssumptions.interestRatePercent.status,
    loanTermYears: profile.financingAssumptions.loanTermYears.status,
    monthlyRentalIncome: profile.expectedMonthlyRent.status,
    propertyTaxes: profile.propertyTaxesMonthly.status,
    insurance: profile.insuranceMonthly.status,
    propertyManagement: propertyManagement.status,
    maintenanceReserve: profile.maintenanceReserveMonthly.status,
    hoa: profile.hoaMonthly.status,
    vacancyReserve: vacancyReserve.status,
    utilities: profile.utilitiesMonthly.status,
  };

  return { inputs, provenance };
}
