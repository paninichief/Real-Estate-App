import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import { AssumptionValue } from "@/components/investor-search/metric-display";
import { formatCurrency } from "@/lib/deal-analyzer/format";

export interface AssumptionsSectionProps {
  profile: PropertyInvestmentProfile;
}

/**
 * Assumptions section (Milestone 4 Part 3, CP4) — the same 11
 * `InvestorAnalysisValue` fields the Data Sources section lists as
 * provenance (`AssumptionSourcesList`), shown here as VALUES instead (via
 * the existing `AssumptionValue` component, which already guarantees a
 * missing value never renders as a fabricated zero). Read-only — no editor,
 * no persistence, matching the approved Part 3 scope.
 */
export function AssumptionsSection({ profile }: AssumptionsSectionProps) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Expected monthly rent</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.expectedMonthlyRent} format={formatCurrency} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Vacancy rate</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.vacancyRatePercent} format={(value) => `${value.toFixed(1)}%`} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Property taxes (monthly)</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.propertyTaxesMonthly} format={formatCurrency} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Insurance (monthly)</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.insuranceMonthly} format={formatCurrency} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">HOA (monthly)</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.hoaMonthly} format={formatCurrency} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Maintenance reserve (monthly)</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.maintenanceReserveMonthly} format={formatCurrency} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Management fee</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.managementFeePercent} format={(value) => `${value.toFixed(1)}%`} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Utilities (monthly)</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.utilitiesMonthly} format={formatCurrency} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Down payment</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.financingAssumptions.downPaymentPercent} format={(value) => `${value.toFixed(1)}%`} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Interest rate</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.financingAssumptions.interestRatePercent} format={(value) => `${value.toFixed(2)}%`} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Loan term</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={profile.financingAssumptions.loanTermYears} format={(value) => `${value} years`} />
        </dd>
      </div>
    </dl>
  );
}
