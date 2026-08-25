import { searchInvestorProperties } from "@/lib/investor-search";
import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";
import { getPropertyMediaProvider } from "@/lib/property-media";
import { InvestorSearchClient } from "@/components/investor-search/investor-search-client";
import { parseSearchUrlState, criteriaOverridesFromUrlState } from "@/components/investor-search/search-url-state";
import type { PropertyPhoto } from "@/types/property";

/**
 * Investor Search (Milestone 4 Part 2 Batch 2; URL-backed state restoration
 * added in Batch 3 section C). Server-rendered initial search over the
 * approved mock property inventory — the page never requires the visitor to
 * type a search first (spec section J). Query-string parameters (written
 * search, strategy, sort, view, filters, and an open Quick View property)
 * are parsed here, server-side, via the same shared, validating
 * `parseSearchUrlState` the client uses for browser back/forward — an
 * unsupported/invalid value always falls back to its default rather than
 * reaching the search engine. This is what makes a reload, or a shared
 * link, restore the same search a visitor had. All subsequent interactivity
 * is handled client-side by `InvestorSearchClient`, calling the same
 * approved, deterministic search engine — never a live API, never AI.
 */
export default async function InvestorSearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawParams = await searchParams;
  const urlSearchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (value === undefined) continue;
    urlSearchParams.set(key, Array.isArray(value) ? (value[0] ?? "") : value);
  }
  const initialUrlState = parseSearchUrlState(urlSearchParams);

  const initialResponse = await searchInvestorProperties({
    query: initialUrlState.query,
    strategy: initialUrlState.strategy,
    sort: initialUrlState.sort,
    criteriaOverrides: criteriaOverridesFromUrlState(initialUrlState),
  });

  const photoEntries = await Promise.all(
    PROPERTY_FIXTURES.map(async (fixture) => [fixture.id, await getPropertyMediaProvider().getPhotos(fixture.id)] as const),
  );
  const photosById: Record<string, PropertyPhoto[]> = Object.fromEntries(photoEntries);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-semibold text-navy-900 dark:text-white">Investor Search</h1>
      <p className="mt-2 max-w-3xl text-base text-ink-600 dark:text-ink-400">
        Describe the kind of investment property you&apos;re looking for in plain English, pick a strategy, or use the
        filters below. Every result uses DealFactor&apos;s same deterministic financial, comparable-sales, and scoring
        engines as the rest of the site — no AI, and nothing is invented.
      </p>
      <p
        role="status"
        className="mt-4 max-w-3xl rounded-md border border-border-subtle bg-surface-muted px-4 py-3 text-sm text-ink-600 dark:text-ink-400"
      >
        These results use DealFactor&apos;s mock demo property inventory for development and testing — they are not
        live listings.
      </p>

      <div className="mt-8">
        <InvestorSearchClient initialResponse={initialResponse} photosById={photosById} initialUrlState={initialUrlState} />
      </div>
    </div>
  );
}
