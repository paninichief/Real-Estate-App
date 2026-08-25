import type { NormalizedProperty } from "@/types/property";
import { LISTING_STATUS_LABELS } from "@/lib/property-data/labels";

export const ANALYSIS_UNAVAILABLE_HEADING = "Investor Analysis unavailable";
export const ANALYSIS_UNAVAILABLE_EXPLANATION =
  "This property exists, but the investment-profile data required to calculate financials, scores, and comparable sales for it is not available. No analysis has been generated.";

export interface AnalysisUnavailableNoticeProps {
  /** The REAL property returned by `assembleInvestorAnalysis`'s `analysis_unavailable` result — never a placeholder. Only its already-resolved facts (address, listing status) are shown; nothing about the missing investment profile is guessed or filled in. */
  property: NormalizedProperty;
}

/**
 * Honest "profile missing" page body (Milestone 4 Part 3, CP5) — rendered
 * only for `assembleInvestorAnalysis`'s `analysis_unavailable` result. The
 * property itself is real and confirmed to exist (this is NOT the
 * `property_not_found` case, which calls `notFound()` instead); only the
 * `PropertyInvestmentProfile` needed to run the financial/comps/scoring
 * engines is missing. Never synthesizes a profile, financials, comps, or a
 * score to fill the gap, and never renders any edit/save/retry/fake-data
 * control — this is a read-only, honest dead end for this property today.
 *
 * CP7 correction: renders the property's own address as this route's
 * page-level `<h1>` (matching the `ready` state's h1, which every OTHER
 * rendered state of this route already has) — previously this branch had no
 * `<h1>` anywhere, an accessibility/structural gap flagged in the CP5
 * review. The heading text and wording are otherwise unchanged; this is
 * purely a semantic-element correction, not a messaging change.
 */
export function AnalysisUnavailableNotice({ property }: AnalysisUnavailableNoticeProps) {
  const address = property.address.value?.formatted ?? "Address not available";
  const listingStatus = property.listingStatus.value !== null ? LISTING_STATUS_LABELS[property.listingStatus.value] : "Not available";

  return (
    <div className="rounded-md border border-border-subtle bg-surface-muted px-6 py-8">
      <h1 className="font-display text-2xl font-semibold text-navy-900 dark:text-white">{address}</h1>
      <p className="mt-1 text-xs text-ink-400">Listing status: {listingStatus}</p>

      <h2 className="mt-6 font-display text-xl font-semibold text-navy-900 dark:text-white">{ANALYSIS_UNAVAILABLE_HEADING}</h2>
      <p className="mt-2 max-w-2xl text-sm text-ink-600 dark:text-ink-400">{ANALYSIS_UNAVAILABLE_EXPLANATION}</p>
    </div>
  );
}
