import type { NormalizedProperty } from "@/types/property";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import type { FinancialCalcResult } from "@/lib/financial-engine/types";
import * as formulas from "@/lib/financial-engine/formulas";
import { toFinancialEngineInputs } from "./to-financial-engine-inputs";

/**
 * The result of one FinancialEngine metric: either a calculated value, or an
 * honest reason it couldn't be produced (missing input, invalid input, or
 * the math itself being undefined, e.g. cap rate at a $0 purchase price).
 * Deliberately simpler than Deal Analyzer's `ManualDealMetricResult` (spec
 * Appendix A.3) — Milestone 4 has no live user-editing UI consuming this
 * yet, so a single honest reason string is enough for the scoring engine
 * that does.
 */
export type InvestorFinancialMetricResult = { status: "calculated"; value: number } | { status: "unavailable"; reason: string };

export interface InvestorFinancialCalculationResults {
  pricePerSquareFoot: InvestorFinancialMetricResult;
  annualRentalIncome: InvestorFinancialMetricResult;
  loanAmount: InvestorFinancialMetricResult;
  monthlyMortgagePayment: InvestorFinancialMetricResult;
  totalMonthlyOperatingExpenses: InvestorFinancialMetricResult;
  totalAnnualOperatingExpenses: InvestorFinancialMetricResult;
  monthlyNOI: InvestorFinancialMetricResult;
  annualNOI: InvestorFinancialMetricResult;
  monthlyCashFlow: InvestorFinancialMetricResult;
  annualCashFlow: InvestorFinancialMetricResult;
  capRate: InvestorFinancialMetricResult;
  cashOnCashReturn: InvestorFinancialMetricResult;
}

function metricFromResult(
  result: FinancialCalcResult<number>,
  divisionByZeroReason?: (field: string) => string,
): InvestorFinancialMetricResult {
  if (result.ok) return { status: "calculated", value: result.value };
  if (result.error.code === "DIVISION_BY_ZERO" && divisionByZeroReason) {
    return { status: "unavailable", reason: divisionByZeroReason(result.error.field) };
  }
  return {
    status: "unavailable",
    reason: result.error.reason ?? `Missing required input: ${result.error.field}.`,
  };
}

/**
 * Runs the existing, already-tested `@/lib/financial-engine/formulas`
 * functions over a mapped property + investment profile. Every calculated
 * number comes directly from those formulas — this file contains no
 * financial math of its own, only sequencing (later formulas need earlier
 * formulas' results) and honest unavailable-reason reporting, mirroring the
 * pattern already established in
 * `@/lib/deal-analyzer/manual-deal-calculations.ts` for Milestone 3.
 */
export function calculateInvestorFinancials(
  property: NormalizedProperty,
  profile: PropertyInvestmentProfile,
): InvestorFinancialCalculationResults {
  const { inputs } = toFinancialEngineInputs(property, profile);

  const expenseInput = {
    propertyTaxes: inputs.propertyTaxes,
    insurance: inputs.insurance,
    propertyManagement: inputs.propertyManagement,
    maintenanceReserve: inputs.maintenanceReserve,
    hoa: inputs.hoa,
    vacancyReserve: inputs.vacancyReserve,
    utilities: inputs.utilities,
  };

  const pricePerSquareFoot = metricFromResult(
    formulas.pricePerSquareFoot({
      totalAcquisitionCost: inputs.totalAcquisitionCost,
      squareFootage: inputs.squareFootage,
    }),
    () => "Price per square foot isn't meaningful with 0 square feet.",
  );

  const annualRentalIncome = metricFromResult(
    formulas.annualRentalIncome({ monthlyRentalIncome: inputs.monthlyRentalIncome }),
  );

  const loanAmount = metricFromResult(
    formulas.loanAmount({ totalAcquisitionCost: inputs.totalAcquisitionCost, downPayment: inputs.downPayment }),
  );

  const monthlyMortgagePayment = metricFromResult(
    formulas.monthlyMortgagePayment({
      loanAmount: loanAmount.status === "calculated" ? loanAmount.value : null,
      interestRate: inputs.interestRate,
      loanTermYears: inputs.loanTermYears,
    }),
    () => "Monthly mortgage payment couldn't be calculated with these financing terms.",
  );

  const totalMonthlyOperatingExpenses = metricFromResult(formulas.totalMonthlyOperatingExpenses(expenseInput));
  const totalAnnualOperatingExpenses = metricFromResult(formulas.totalAnnualOperatingExpenses(expenseInput));

  const monthlyNOI = metricFromResult(
    formulas.monthlyNOI({ monthlyRentalIncome: inputs.monthlyRentalIncome, ...expenseInput }),
  );
  const annualNOI = metricFromResult(
    formulas.annualNOI({ monthlyRentalIncome: inputs.monthlyRentalIncome, ...expenseInput }),
  );

  const monthlyCashFlow = metricFromResult(
    formulas.monthlyCashFlow({
      monthlyNOI: monthlyNOI.status === "calculated" ? monthlyNOI.value : null,
      monthlyMortgagePayment: monthlyMortgagePayment.status === "calculated" ? monthlyMortgagePayment.value : null,
    }),
  );

  const annualCashFlow = metricFromResult(
    formulas.annualCashFlow({
      monthlyCashFlow: monthlyCashFlow.status === "calculated" ? monthlyCashFlow.value : null,
    }),
  );

  const capRate = metricFromResult(
    formulas.capRate({
      annualNOI: annualNOI.status === "calculated" ? annualNOI.value : null,
      totalAcquisitionCost: inputs.totalAcquisitionCost,
    }),
    () => "Cap rate isn't meaningful with a $0 purchase price.",
  );

  const cashOnCashReturn = metricFromResult(
    formulas.cashOnCashReturn({
      annualCashFlow: annualCashFlow.status === "calculated" ? annualCashFlow.value : null,
      downPayment: inputs.downPayment,
    }),
    () => "Cash-on-cash return isn't meaningful with $0 down payment.",
  );

  return {
    pricePerSquareFoot,
    annualRentalIncome,
    loanAmount,
    monthlyMortgagePayment,
    totalMonthlyOperatingExpenses,
    totalAnnualOperatingExpenses,
    monthlyNOI,
    annualNOI,
    monthlyCashFlow,
    annualCashFlow,
    capRate,
    cashOnCashReturn,
  };
}
