import type { NormalizedProperty, OccupancyStatus, PropertyCondition, PropertyFact } from "@/types/property";
import type { PropertyInvestmentProfile } from "@/types/investment-profile";
import type { ComparableSalesResult } from "@/types/comparable-sale";
import { buildDataSourceRow } from "@/lib/property-data/data-source-row";
import { DataSourcesPanel, type DataSourceRow } from "@/components/property/data-sources-panel";
import { LISTING_STATUS_LABELS, PROPERTY_TYPE_LABELS } from "@/lib/property-data/labels";
import { OCCUPANCY_STATUS_LABELS } from "@/components/investor-search/labels";
import { AssumptionSourcesList } from "../assumption-sources-list";

/** Small, local duplicate of the same 4-entry map used by `property-condition-section.tsx` (CP3) and `risk-analysis-section.tsx` — kept file-local rather than shared, consistent with this codebase's established tolerance for tiny per-file label maps over premature shared abstraction. */
const PROPERTY_CONDITION_LABELS: Record<PropertyCondition, string> = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
};

/**
 * CP4 correction: `condition`/`occupancyStatus` are optional at the
 * `NormalizedProperty` type level (a future provider could omit the key
 * entirely, and `condition` specifically is never populated by the current
 * `MockFixtureAdapter` — confirmed via direct read of
 * `mock-fixture-adapter.ts`, which never references it at all, unlike
 * `occupancyStatus`, which it always resolves via `resolveSourceValues()`
 * even when empty). Without this, the two facts behaved inconsistently:
 * occupancy's row always appeared (since the adapter always hands back a
 * real object) while condition's row silently never appeared for any
 * current fixture. This synthesizes a `"not_available"` `PropertyFact` —
 * display-layer only, never written back to `property`/the adapter, never
 * inventing a value or source — so BOTH rows always render, honestly
 * reading "Not available" when the underlying fact is missing, exactly like
 * every other row in this panel already does.
 */
function notAvailableFact<T>(): PropertyFact<T> {
  return {
    value: null,
    provenance: {
      status: "not_available",
      source: null,
      retrievedAt: null,
      confidence: null,
      selectionRule: "no_data",
      selectionExplanation: "This fact was not reported for this property.",
    },
    sourceValues: [],
  };
}

export interface DataSourcesSectionProps {
  property: NormalizedProperty;
  profile: PropertyInvestmentProfile;
  rubricVersion: string;
  comps: ComparableSalesResult;
}

/**
 * Data Sources section (Milestone 4 Part 3, CP4) — the same 8 `PropertyFact`
 * rows the general property page already shows (via the SAME, unmodified
 * `buildDataSourceRow`/`DataSourcesPanel`), plus `condition` and
 * `occupancyStatus` (10 total), plus the 11 investor-analysis assumptions'
 * provenance (`AssumptionSourcesList`), plus the scoring rubric version and
 * the comps range methodology. Every value is read directly from the
 * assembled data — no new source, status, or explanation is invented.
 */
export function DataSourcesSection({ property, profile, rubricVersion, comps }: DataSourcesSectionProps) {
  const propertyRows: DataSourceRow[] = [
    buildDataSourceRow("price", "Price", property.price, (v) => `$${v.toLocaleString()}`),
    buildDataSourceRow("listingStatus", "Listing status", property.listingStatus, (v) => LISTING_STATUS_LABELS[v]),
    buildDataSourceRow("propertyType", "Property type", property.propertyType, (v) => PROPERTY_TYPE_LABELS[v]),
    buildDataSourceRow("bedrooms", "Bedrooms", property.bedrooms),
    buildDataSourceRow("bathrooms", "Bathrooms", property.bathrooms),
    buildDataSourceRow("squareFootage", "Square footage", property.squareFootage, (v) => `${v.toLocaleString()} sqft`),
    buildDataSourceRow("lotSizeSqft", "Lot size", property.lotSizeSqft, (v) => `${v.toLocaleString()} sqft`),
    buildDataSourceRow("yearBuilt", "Year built", property.yearBuilt),
    // Both are optional at the type level — always rendered (never conditionally omitted, matching every other
    // row above), using the real fact when present or an honest, display-only "not available" fact when absent.
    // See `notAvailableFact` — value/source are never invented, and `NormalizedProperty` is never mutated.
    buildDataSourceRow("condition", "Condition", property.condition ?? notAvailableFact<PropertyCondition>(), (v) => PROPERTY_CONDITION_LABELS[v]),
    buildDataSourceRow(
      "occupancyStatus",
      "Occupancy status",
      property.occupancyStatus ?? notAvailableFact<OccupancyStatus>(),
      (v) => OCCUPANCY_STATUS_LABELS[v],
    ),
  ];

  return (
    <div className="flex flex-col gap-6 text-sm">
      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-ink-400">Property facts</h4>
        <div className="mt-2">
          <DataSourcesPanel rows={propertyRows} />
        </div>
      </div>

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-ink-400">Investor-analysis assumptions</h4>
        <div className="mt-2">
          <AssumptionSourcesList profile={profile} />
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Scoring rubric version</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">{rubricVersion}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Comparable-sales range methodology</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {comps.rangeMethodology === "v1_heuristic_range"
              ? "v1 heuristic range — a fixed percentage spread, not a statistically validated confidence interval."
              : "Not available"}
          </dd>
        </div>
      </dl>
    </div>
  );
}
