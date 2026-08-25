import type { InvestorAnalysisValue, PropertyInvestmentProfile } from "@/types/investment-profile";
import { StatusPill } from "@/components/investor-search/status-pill";
import { INVESTOR_INPUT_STATUS_LABELS } from "@/components/investor-search/labels";

interface AssumptionSourceRow {
  key: string;
  label: string;
  get: (profile: PropertyInvestmentProfile) => InvestorAnalysisValue<number>;
}

/** All 11 `InvestorAnalysisValue` fields on `PropertyInvestmentProfile` — the same 11 fields `AssumptionsSection` shows as values, shown here as provenance only (Data Sources section, CP4). */
const ASSUMPTION_SOURCE_ROWS: AssumptionSourceRow[] = [
  { key: "expectedMonthlyRent", label: "Expected monthly rent", get: (p) => p.expectedMonthlyRent },
  { key: "vacancyRatePercent", label: "Vacancy rate", get: (p) => p.vacancyRatePercent },
  { key: "propertyTaxesMonthly", label: "Property taxes (monthly)", get: (p) => p.propertyTaxesMonthly },
  { key: "insuranceMonthly", label: "Insurance (monthly)", get: (p) => p.insuranceMonthly },
  { key: "hoaMonthly", label: "HOA (monthly)", get: (p) => p.hoaMonthly },
  { key: "maintenanceReserveMonthly", label: "Maintenance reserve (monthly)", get: (p) => p.maintenanceReserveMonthly },
  { key: "managementFeePercent", label: "Management fee", get: (p) => p.managementFeePercent },
  { key: "utilitiesMonthly", label: "Utilities (monthly)", get: (p) => p.utilitiesMonthly },
  { key: "downPaymentPercent", label: "Down payment", get: (p) => p.financingAssumptions.downPaymentPercent },
  { key: "interestRatePercent", label: "Interest rate", get: (p) => p.financingAssumptions.interestRatePercent },
  { key: "loanTermYears", label: "Loan term", get: (p) => p.financingAssumptions.loanTermYears },
];

/**
 * Provenance-only listing of every investor-analysis assumption (Milestone 4
 * Part 3, CP4) — used exclusively by the Data Sources section. Every status
 * label and optional note is read directly off the real
 * `PropertyInvestmentProfile`; nothing here is inferred or reconstructed.
 * `AssumptionsSection` shows these same 11 fields as VALUES instead — the
 * two are deliberately separate, single-purpose components.
 */
export function AssumptionSourcesList({ profile }: { profile: PropertyInvestmentProfile }) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {ASSUMPTION_SOURCE_ROWS.map(({ key, label, get }) => {
        const value = get(profile);
        return (
          <li key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
            <span className="text-navy-900 dark:text-white">{label}</span>
            <span className="inline-flex flex-wrap items-center gap-2">
              <StatusPill>{INVESTOR_INPUT_STATUS_LABELS[value.status]}</StatusPill>
              {value.note && <span className="text-xs text-ink-400">{value.note}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
