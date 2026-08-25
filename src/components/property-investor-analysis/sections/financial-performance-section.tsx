import type { InvestorFinancialCalculationResults, InvestorFinancialMetricResult } from "@/lib/investor-analysis/calculate-investor-financials";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import { FinancialMetricValue, AssumptionValue } from "@/components/investor-search/metric-display";
import { formatCurrency, formatPercent } from "@/lib/deal-analyzer/format";

export interface FinancialPerformanceSectionProps {
  financials: InvestorFinancialCalculationResults;
  profile: PropertyInvestmentProfile;
}

/**
 * CP4 correction: the shared, already-approved `FinancialMetricValue`
 * (Part 2, `metric-display.tsx`) intentionally renders only "Not available"
 * for an unavailable metric — it never shows that metric's own `reason`,
 * and is deliberately left unmodified here (out of CP4's scope). This local
 * helper surfaces that same `reason` verbatim, immediately beneath the
 * metric, ONLY when `status === "unavailable"` — never for a calculated
 * metric (including a genuinely calculated `0`, which is a real value, not
 * a reason to explain). No new explanation text is generated; the string is
 * read directly off the engine's own result object.
 */
function UnavailableReason({ result }: { result: InvestorFinancialMetricResult }) {
  if (result.status !== "unavailable") return null;
  return <p className="mt-1 text-xs text-ink-400">{result.reason}</p>;
}

/**
 * Financial Performance section (Milestone 4 Part 3, CP4) — every one of the
 * 12 `InvestorFinancialCalculationResults` metrics, plus the assumptions
 * that feed them, all read directly off the already-assembled data. No
 * formula is recomputed or duplicated; an unavailable metric shows both
 * "Not available" (via `FinancialMetricValue`) and its own engine-provided
 * `reason` (via `UnavailableReason`, above), never a fabricated zero — and a
 * genuinely calculated `0` renders as a legitimate `0`, never mistaken for
 * "unavailable".
 */
export function FinancialPerformanceSection({ financials, profile }: FinancialPerformanceSectionProps) {
  return (
    <div className="flex flex-col gap-6 text-sm">
      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-ink-400">Calculated metrics</h4>
        <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-ink-400">Price per square foot</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.pricePerSquareFoot} format={formatCurrency} />
              <UnavailableReason result={financials.pricePerSquareFoot} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Annual rental income</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.annualRentalIncome} format={formatCurrency} />
              <UnavailableReason result={financials.annualRentalIncome} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Loan amount</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.loanAmount} format={formatCurrency} />
              <UnavailableReason result={financials.loanAmount} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Monthly mortgage payment</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.monthlyMortgagePayment} format={formatCurrency} />
              <UnavailableReason result={financials.monthlyMortgagePayment} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Total monthly operating expenses</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.totalMonthlyOperatingExpenses} format={formatCurrency} />
              <UnavailableReason result={financials.totalMonthlyOperatingExpenses} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Total annual operating expenses</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.totalAnnualOperatingExpenses} format={formatCurrency} />
              <UnavailableReason result={financials.totalAnnualOperatingExpenses} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Monthly NOI</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.monthlyNOI} format={formatCurrency} />
              <UnavailableReason result={financials.monthlyNOI} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Annual NOI</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.annualNOI} format={formatCurrency} />
              <UnavailableReason result={financials.annualNOI} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Monthly cash flow</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.monthlyCashFlow} format={formatCurrency} />
              <UnavailableReason result={financials.monthlyCashFlow} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Annual cash flow</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.annualCashFlow} format={formatCurrency} />
              <UnavailableReason result={financials.annualCashFlow} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Cap rate</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.capRate} format={formatPercent} />
              <UnavailableReason result={financials.capRate} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Cash-on-cash return</dt>
            <dd className="mt-0.5">
              <FinancialMetricValue result={financials.cashOnCashReturn} format={formatPercent} />
              <UnavailableReason result={financials.cashOnCashReturn} />
            </dd>
          </div>
        </dl>
      </div>

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-ink-400">Assumptions feeding these metrics</h4>
        <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-ink-400">Expected monthly rent</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.expectedMonthlyRent} format={formatCurrency} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Vacancy rate</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.vacancyRatePercent} format={(value) => `${value.toFixed(1)}%`} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Property taxes (monthly)</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.propertyTaxesMonthly} format={formatCurrency} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Insurance (monthly)</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.insuranceMonthly} format={formatCurrency} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">HOA (monthly)</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.hoaMonthly} format={formatCurrency} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Maintenance reserve (monthly)</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.maintenanceReserveMonthly} format={formatCurrency} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Management fee</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.managementFeePercent} format={(value) => `${value.toFixed(1)}%`} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Utilities (monthly)</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.utilitiesMonthly} format={formatCurrency} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Down payment</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.financingAssumptions.downPaymentPercent} format={(value) => `${value.toFixed(1)}%`} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Interest rate</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.financingAssumptions.interestRatePercent} format={(value) => `${value.toFixed(2)}%`} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">Loan term</dt>
            <dd className="mt-0.5">
              <AssumptionValue value={profile.financingAssumptions.loanTermYears} format={(value) => `${value} years`} />
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
