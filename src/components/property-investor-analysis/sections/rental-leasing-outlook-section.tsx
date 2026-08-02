import type { InvestorAnalysisValue } from "@/types/investment-profile";
import { AssumptionValue } from "@/components/investor-search/metric-display";
import { formatCurrency } from "@/lib/deal-analyzer/format";

export const RENTAL_LEASING_GAP_EXPLANATION = "Rental demand and time-to-lease data aren't modeled yet.";

export interface RentalLeasingOutlookSectionProps {
  expectedMonthlyRent: InvestorAnalysisValue<number>;
  vacancyRatePercent: InvestorAnalysisValue<number>;
}

/** Rental and Leasing Outlook section (Milestone 4 Part 3, CP3) — only `expectedMonthlyRent`/`vacancyRatePercent` (both `InvestorAnalysisValue`, rendered with their real provenance via `AssumptionValue`); never a computed leasing score or demand forecast. */
export function RentalLeasingOutlookSection({ expectedMonthlyRent, vacancyRatePercent }: RentalLeasingOutlookSectionProps) {
  return (
    <dl className="flex flex-col gap-3 text-sm">
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Expected rent</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={expectedMonthlyRent} format={formatCurrency} />
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Vacancy rate</dt>
        <dd className="mt-0.5">
          <AssumptionValue value={vacancyRatePercent} format={(value) => `${value.toFixed(1)}%`} />
        </dd>
      </div>
      <p className="text-xs text-ink-400">{RENTAL_LEASING_GAP_EXPLANATION}</p>
    </dl>
  );
}
