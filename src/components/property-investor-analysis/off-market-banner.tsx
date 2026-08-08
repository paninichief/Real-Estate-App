/**
 * Off-market status banner for the Full Investor Analysis page (Milestone 4
 * Part 3, CP4) — mirrors the general property page's own off-market banner
 * markup (`src/app/property/[propertyId]/page.tsx`) verbatim, as a small
 * deliberate duplication rather than a shared import, since that route must
 * never be edited or coupled to this new page. The caller decides whether to
 * render this at all (`{isOffMarket && <OffMarketBanner />}`) using the SAME
 * `isOffMarket` flag that drives the top summary's price/recommendation
 * wording, so the two can never disagree.
 */
export function OffMarketBanner() {
  return (
    <div
      role="status"
      className="rounded-md border border-gold-500 bg-surface-muted px-4 py-3 text-sm font-medium text-navy-900 dark:text-white"
    >
      Off-market property — not currently listed for sale. Facts below reflect the most recently available
      information.
    </div>
  );
}
