import type { NormalizedProperty } from "@/types/property";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import type { FinancialCalcResult } from "@/lib/financial-engine/types";
import * as formulas from "@/lib/financial-engine/formulas";
import {
  toFinancialEngineInputs,
  type InvestorFinancialInputProvenance,
  type InvestorFinancialInputSourceStatus,
} from "./to-financial-engine-inputs";

/**
 * The result of one FinancialEngine metric: either a calculated value, or an
 * honest reason it couldn't be produced (missing input, invalid input, or
 * the math itself being undefined, e.g. cap rate at a $0 purchase price).
 * Deliberately simpler than Deal Analyzer's `ManualDealMetricResult` (spec
 * Appendix A.3) — Milestone 4 has no live user-editing UI consuming this
 * yet, so a single honest reason string is enough for the scoring engine
 * that does.
 */
export type InvestorFinancialMetricResult =
  | { status: "calculated"; value: number; provenance?: FinancialMetricProvenance }
  | { status: "unavailable"; reason: string };

/**
 * Batch 5A-1b (Finding 5: estimate-based financial disclosures). A compact,
 * UI-facing rollup of whatever `InvestorFinancialInputProvenance` (already
 * computed by `toFinancialEngineInputs`, previously discarded here) reports
 * for the specific inputs a given "calculated" metric actually depends on.
 * `not_available`/`insufficient_data` are deliberately excluded from this
 * type — a genuinely missing REQUIRED input already makes the metric itself
 * report `"unavailable"`, never `"calculated"`, so those two statuses can
 * never actually reach a rollup call (see `rollupProvenance`'s own comment).
 */
export type FinancialMetricProvenance = "source_supported" | "user_input" | "estimated" | "estimate_based";

const PROVENANCE_BUCKET_RANK: Record<FinancialMetricProvenance, number> = {
  source_supported: 0,
  user_input: 1,
  estimated: 2,
  estimate_based: 3,
};

/** Maps one raw property-fact/investor-input status to its display bucket. `null` for the two statuses a "calculated" result's inputs can never actually carry. */
function provenanceBucket(status: InvestorFinancialInputSourceStatus): FinancialMetricProvenance | null {
  switch (status) {
    case "confirmed":
    case "reported":
      return "source_supported";
    case "user_input":
      return "user_input";
    case "estimated":
      return "estimated";
    case "mock_estimate":
    case "default_assumption":
    case "low_confidence":
    case "unverified":
      return "estimate_based";
    case "not_available":
    case "insufficient_data":
      return null;
  }
}

/**
 * "Worst input wins" — a metric's overall provenance is the least-trusted
 * bucket among every field it actually depends on, never renormalized or
 * averaged away. Reuses `toFinancialEngineInputs`'s own already-computed
 * provenance verbatim; never re-derives which inputs feed which metric from
 * scratch anywhere else (see the per-metric field lists below, which mirror
 * this file's own existing formula sequencing).
 */
function rollupProvenance(statuses: InvestorFinancialInputSourceStatus[]): FinancialMetricProvenance {
  let worst: FinancialMetricProvenance = "source_supported";
  for (const status of statuses) {
    const bucket = provenanceBucket(status);
    if (bucket && PROVENANCE_BUCKET_RANK[bucket] > PROVENANCE_BUCKET_RANK[worst]) {
      worst = bucket;
    }
  }
  return worst;
}

/** Every provenance field `monthlyNOI`/`monthlyCashFlow` reads (rent + the seven expense fields) plus the mortgage-payment side (via `loanAmount`) — mirrors `expenseInput`/the formula calls below exactly, nothing re-derived. */
const CASH_FLOW_PROVENANCE_FIELDS: Array<keyof InvestorFinancialInputProvenance> = [
  "monthlyRentalIncome",
  "propertyTaxes",
  "insurance",
  "propertyManagement",
  "maintenanceReserve",
  "hoa",
  "vacancyReserve",
  "utilities",
  "totalAcquisitionCost",
  "downPayment",
  "interestRate",
  "loanTermYears",
];
/** Same NOI-side fields as cash flow, plus `totalAcquisitionCost` — no financing fields, since cap rate is unlevered. */
const CAP_RATE_PROVENANCE_FIELDS: Array<keyof InvestorFinancialInputProvenance> = [
  "monthlyRentalIncome",
  "propertyTaxes",
  "insurance",
  "propertyManagement",
  "maintenanceReserve",
  "hoa",
  "vacancyReserve",
  "utilities",
  "totalAcquisitionCost",
];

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
  provenance?: FinancialMetricProvenance,
): InvestorFinancialMetricResult {
  if (result.ok) return { status: "calculated", value: result.value, provenance };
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
  const { inputs, provenance } = toFinancialEngineInputs(property, profile);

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

  const cashFlowProvenance = rollupProvenance(CASH_FLOW_PROVENANCE_FIELDS.map((field) => provenance[field]));
  const capRateProvenance = rollupProvenance(CAP_RATE_PROVENANCE_FIELDS.map((field) => provenance[field]));

  const monthlyCashFlow = metricFromResult(
    formulas.monthlyCashFlow({
      monthlyNOI: monthlyNOI.status === "calculated" ? monthlyNOI.value : null,
      monthlyMortgagePayment: monthlyMortgagePayment.status === "calculated" ? monthlyMortgagePayment.value : null,
    }),
    undefined,
    cashFlowProvenance,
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
    capRateProvenance,
  );

  const cashOnCashReturn = metricFromResult(
    formulas.cashOnCashReturn({
      annualCashFlow: annualCashFlow.status === "calculated" ? annualCashFlow.value : null,
      downPayment: inputs.downPayment,
    }),
    () => "Cash-on-cash return isn't meaningful with $0 down payment.",
    // cashOnCashReturn derives from annualCashFlow (= monthlyCashFlow) plus downPayment, already in CASH_FLOW_PROVENANCE_FIELDS.
    cashFlowProvenance,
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
