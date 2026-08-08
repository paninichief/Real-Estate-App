import type { ComparableSalesResult } from "@/types/comparable-sale";
import { formatCurrency } from "@/lib/deal-analyzer/format";
import { StatusPill } from "@/components/investor-search/status-pill";
import { COMPS_STATUS_LABELS } from "@/components/investor-search/labels";
import { ComparableSaleCard } from "../comparable-sale-card";

const NOT_AVAILABLE = "Not available";

export interface PricingComparablesSectionProps {
  /** `property.price.value` — labeled per `isOffMarket`, matching the top summary's own price line so the two can never disagree. */
  price: number | null;
  isOffMarket: boolean;
  comps: ComparableSalesResult;
}

/**
 * Pricing and Comparable Sales section (Milestone 4 Part 3, CP4) — the
 * comps-level aggregate output plus the full selected-comp list, entirely
 * from `evaluateComparableSales()`'s real, mock-fixture-driven output. Never
 * invents a valuation when the engine's own rules already say evidence is
 * insufficient (`status === "insufficient_data"` renders honestly, not a
 * fabricated number), and never makes a live RentCast call.
 */
export function PricingComparablesSection({ price, isOffMarket, comps }: PricingComparablesSectionProps) {
  const priceLabel = isOffMarket ? "Price on record" : "Asking price";

  return (
    <div className="flex flex-col gap-4 text-sm">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">{priceLabel}</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">{price !== null ? formatCurrency(price) : NOT_AVAILABLE}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Estimated fair value</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {comps.estimatedFairValue !== null ? formatCurrency(comps.estimatedFairValue) : NOT_AVAILABLE}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Likely value range</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {comps.likelyValueRange ? `${formatCurrency(comps.likelyValueRange.low)} – ${formatCurrency(comps.likelyValueRange.high)}` : NOT_AVAILABLE}
            {comps.rangeMethodology === "v1_heuristic_range" && (
              <span className="ml-2 text-xs text-ink-400">(v1 heuristic range — not a statistically validated confidence interval)</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Confidence</dt>
          <dd className="mt-0.5 inline-flex flex-wrap items-center gap-2">
            <StatusPill tone={comps.status === "confident" ? "neutral" : "warning"}>{COMPS_STATUS_LABELS[comps.status]}</StatusPill>
            {comps.confidence !== null && <span className="text-xs text-ink-400">{Math.round(comps.confidence * 100)}%</span>}
            {comps.evidenceCoverage !== null && (
              <span className="text-xs text-ink-400">evidence coverage {Math.round(comps.evidenceCoverage * 100)}%</span>
            )}
          </dd>
        </div>
      </dl>

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-ink-400">Selected comparable sales</h4>
        {comps.comps.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-3">
            {comps.comps.map((scoredComp) => (
              <ComparableSaleCard key={scoredComp.comp.id} scoredComp={scoredComp} />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-600 dark:text-ink-400">No comparable sales are available for this property.</p>
        )}
      </div>
    </div>
  );
}
