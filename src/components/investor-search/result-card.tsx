import type { InvestorSearchResult, InvestorSearchViewMode } from "@/types/investor-search";
import type { PropertyPhoto, PropertyType } from "@/types/property";
import { PropertyCardThumbnail } from "@/components/property/property-card-thumbnail";
import { formatCurrency, formatPercent } from "@/lib/deal-analyzer/format";
import { PROPERTY_TYPE_LABELS } from "@/lib/property-data/labels";
import { FinancialMetricValue, AssumptionValue, ScoreValue, MatchScoreValue } from "./metric-display";
import { SaveHeartButton } from "./save-heart-button";
import { OCCUPANCY_STATUS_LABELS } from "./labels";
import { hasMapCoordinates } from "./map-coordinates";

const NOT_AVAILABLE = "Not available";

/**
 * Same direct, unambiguous property-type → unit-count mapping the approved
 * search engine itself uses for filtering (see filter.ts's own
 * `UNIT_COUNT_BY_PROPERTY_TYPE`) — reused here for DISPLAY only, never for
 * filtering (that stays exclusively inside the engine).
 */
const DISPLAY_UNIT_COUNT: Partial<Record<PropertyType, number>> = {
  single_family: 1,
  condo: 1,
  townhouse: 1,
  duplex: 2,
  triplex: 3,
  fourplex: 4,
};

export function ResultCard({
  result,
  viewMode,
  photos,
  onOpenQuickView,
  isSelected = false,
}: {
  result: InvestorSearchResult;
  viewMode: InvestorSearchViewMode;
  photos: PropertyPhoto[];
  /** Milestone 4 Part 2 Batch 3: opens the Quick View panel for this property. The button below never sits inside the address `<Link>`, so opening Quick View never also triggers card navigation. The optional trigger element (Batch 5A-1a) lets the caller restore focus to the exact button that was clicked. */
  onOpenQuickView: (propertyId: string, triggerElement?: HTMLElement) => void;
  /** Milestone 4 Part 2 Batch 4B: true when this property's marker is the selected one in Split view — "keep the selected card visible where practical" also gets a light visual highlight here, connecting the card to its marker. Unused (defaults false) outside Split view. */
  isSelected?: boolean;
}) {
  const { property, profile, financials, scoreReport, matchScore, matchScoreStatus, matchScoreConfidence, matchReasons, notices, rubricVersion } =
    result;
  const address = property.address.value;
  const headingId = `result-${property.id}-heading`;
  const isList = viewMode === "list";
  const unitCount = DISPLAY_UNIT_COUNT[property.propertyType.value ?? "unknown"];

  return (
    <li>
      <article
        aria-labelledby={headingId}
        className={`flex overflow-hidden rounded-lg border bg-surface ${isList ? "flex-col sm:flex-row" : "flex-col"} ${
          isSelected ? "border-gold-500 ring-2 ring-gold-500" : "border-border-subtle"
        }`}
      >
        {/*
          Batch 2A section A: a compact, fixed-cap thumbnail so the card's
          investment information (price, scores, Quick Numbers) is visible
          without excessive scrolling. `aspect-video` (16:9) stays a
          reasonable ratio for a future real photo; `max-h-*` hard-caps the
          rendered height regardless of card width, and the underlying
          `PropertyPhotoImage` already applies `object-cover` so a future
          real photo is cropped to fill this box, never stretched.
        */}
        <div className={isList ? "sm:w-40 sm:flex-none" : "w-full"}>
          <PropertyCardThumbnail
            photos={photos}
            className={isList ? "aspect-video h-28 max-h-28 w-full sm:aspect-square sm:h-full sm:max-h-none" : "aspect-video max-h-40 w-full"}
          />
        </div>

        <div className="flex flex-1 flex-col gap-4 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={headingId} className="font-display text-lg font-semibold text-navy-900 dark:text-white">
                {/*
                 * CP-corrective (cross-route Back/state-restoration fix): a plain native `<a>`, not `next/link` —
                 * see the identical, fuller rationale in quick-view-panel.tsx. Leaving Investor Search via a
                 * client-side transition copies Next's own router bookkeeping forward from this page's first real
                 * navigation without ever refreshing it for the raw pushState URLs this page writes itself, so a
                 * later cross-route Back restores that stale bookkeeping instead of the real search state. A plain
                 * document navigation removes Next's client router from this hop entirely, so native browser
                 * history restores the exact URL/state on Back.
                 */}
                <a href={`/property/${property.id}`} className="hover:underline">
                  {address?.line1 ?? "Address not available"}
                </a>
              </h3>
              <p className="text-sm text-ink-600 dark:text-ink-400">
                {address ? `${address.city}, ${address.state} ${address.zip}` : NOT_AVAILABLE}
              </p>
              {!hasMapCoordinates(result) && (
                <p className="mt-0.5 text-xs text-ink-400">Map location not available for this property.</p>
              )}
            </div>
            <div className="flex flex-none flex-col items-end gap-2">
              <button
                type="button"
                id={`qv-trigger-${property.id}`}
                onClick={(event) => onOpenQuickView(property.id, event.currentTarget)}
                className="rounded-md border border-border-subtle px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-gold-500 dark:text-white"
              >
                Quick view
              </button>
              <SaveHeartButton propertyAddress={address?.formatted ?? property.id} />
            </div>
          </div>

          <p className="text-xl font-semibold tabular-nums text-navy-900 dark:text-white">
            {property.price.value != null ? formatCurrency(property.price.value) : NOT_AVAILABLE}
          </p>

          {/*
            Batch 2B: the facts grid previously switched to 3 columns at the
            `sm` VIEWPORT breakpoint regardless of how wide this particular
            CARD actually was — in a narrow 3-per-row desktop grid, that
            squeezed a long value like "Condominium" into a track too narrow
            to hold it, and with no `min-w-0`/wrap constraint on the grid
            item, the text overflowed straight into the next column ("Bedrooms"
            2), rendering as "Condominium2". Column count is now driven by
            `isList` (this card's own actual layout) instead of viewport
            width: grid cards stay a safe 2 columns; list-row cards, which
            are visibly wider once they switch to a horizontal layout, may
            use 3. `min-w-0` lets each grid item shrink below its content's
            natural width, and `break-words` lets a long label wrap onto a
            second line rather than spill outside its column.
          */}
          <dl className={`grid grid-cols-2 gap-x-4 gap-y-2 text-sm ${isList ? "sm:grid-cols-3" : ""}`}>
            <div className="min-w-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Type</dt>
              <dd className="mt-0.5 break-words text-navy-900 dark:text-white">
                {property.propertyType.value ? PROPERTY_TYPE_LABELS[property.propertyType.value] : NOT_AVAILABLE}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Bedrooms</dt>
              <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{property.bedrooms.value ?? NOT_AVAILABLE}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Bathrooms</dt>
              <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{property.bathrooms.value ?? NOT_AVAILABLE}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Square footage</dt>
              <dd className="mt-0.5 break-words text-navy-900 dark:text-white">
                {property.squareFootage.value != null ? `${property.squareFootage.value.toLocaleString()} sqft` : NOT_AVAILABLE}
              </dd>
            </div>
            {unitCount !== undefined && (
              <div className="min-w-0">
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Units</dt>
                <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{unitCount}</dd>
              </div>
            )}
            {property.occupancyStatus?.value != null && (
              <div className="min-w-0">
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Occupancy</dt>
                <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{OCCUPANCY_STATUS_LABELS[property.occupancyStatus.value]}</dd>
              </div>
            )}
          </dl>

          <div className="border-t border-border-subtle pt-3">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-400">{scoreReport.recommendation}</p>
            <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Overall investor score</dt>
                <dd className="mt-0.5">
                  <ScoreValue score={scoreReport.overall.score} status={scoreReport.overall.status} likelyRange={scoreReport.overall.likelyRange} />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Match score</dt>
                <dd className="mt-0.5">
                  <MatchScoreValue matchScore={matchScore} matchScoreStatus={matchScoreStatus} matchScoreConfidence={matchScoreConfidence} />
                </dd>
              </div>
            </div>
            {matchReasons.length > 0 && (
              <ul className="mt-2 flex flex-col gap-0.5 text-sm text-ink-600 dark:text-ink-400">
                {matchReasons.map((reason) => (
                  <li key={reason.text}>• {reason.text}</li>
                ))}
              </ul>
            )}
          </div>

          <div aria-label="Quick numbers" className="border-t border-border-subtle pt-3">
            <h4 className="text-xs font-medium uppercase tracking-wide text-ink-400">Quick numbers</h4>
            <dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-400">Expected monthly rent</dt>
                <dd className="mt-0.5">
                  <AssumptionValue value={profile.expectedMonthlyRent} format={formatCurrency} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-400">Monthly cash flow</dt>
                <dd className="mt-0.5">
                  <FinancialMetricValue result={financials.monthlyCashFlow} format={formatCurrency} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-400">Cap rate</dt>
                <dd className="mt-0.5">
                  <FinancialMetricValue result={financials.capRate} format={formatPercent} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-400">Cash-on-cash return</dt>
                <dd className="mt-0.5">
                  <FinancialMetricValue result={financials.cashOnCashReturn} format={formatPercent} />
                </dd>
              </div>
            </dl>
          </div>

          {notices.length > 0 && (
            <ul className="flex flex-col gap-1 text-xs text-ink-600 dark:text-ink-400">
              {notices.map((notice) => (
                <li key={notice.code}>{notice.message}</li>
              ))}
            </ul>
          )}

          <details className="mt-auto text-xs text-ink-400">
            <summary className="cursor-pointer">Details</summary>
            <p className="mt-1">Scoring rubric version: {rubricVersion}</p>
          </details>
        </div>
      </article>
    </li>
  );
}
