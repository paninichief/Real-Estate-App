"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { runInvestorSearch } from "@/lib/investor-search/search-action";
import { sortResults } from "@/lib/investor-search/sort";
import type {
  InvestorSearchCriteria,
  InvestorSearchResponse,
  InvestorSearchSort,
  InvestorSearchStrategy,
  InvestorSearchViewMode,
  SearchNotice,
} from "@/types/investor-search";
import type { PropertyPhoto } from "@/types/property";
import { SearchInput } from "./search-input";
import { StrategyQuickSelects } from "./strategy-quick-selects";
import { FilterPanel } from "./filter-panel";
import type { FilterFormState } from "./filter-values";
import { SortControl } from "./sort-control";
import { ViewModeToggle } from "./view-mode-toggle";
import { SearchNotices } from "./search-notices";
import { ResultCard } from "./result-card";
import { QuickViewPanel } from "./quick-view-panel";
import { InvestorSearchMapLoader } from "./investor-search-map-loader";
import {
  type SearchUrlState,
  buildSearchUrlParams,
  parseSearchUrlState,
  criteriaOverridesFromUrlState,
  resolveQuickViewPropertyId,
} from "./search-url-state";

interface SearchParams {
  query: string;
  strategy: InvestorSearchStrategy | undefined;
  sort: InvestorSearchSort;
  overrides: Partial<InvestorSearchCriteria>;
}

const SORT_NOTICE_CODE = "sort_data_unavailable";

function mergeSortNotice(notices: SearchNotice[], notice: SearchNotice | null): SearchNotice[] {
  const withoutOldSortNotice = notices.filter((n) => n.code !== SORT_NOTICE_CODE);
  return notice ? [...withoutOldSortNotice, notice] : withoutOldSortNotice;
}

/**
 * Owns all Investor Search page interactivity (Milestone 4 Part 2 Batches 2
 * and 3). Every result on screen comes from the approved, deterministic
 * `searchInvestorProperties` engine (or, for a sort-only change, the
 * approved `sortResults` re-sort of the results already on screen) — this
 * component never fabricates a result, never calls a live API, and never
 * calls an AI model.
 *
 * URL sync (Batch 3 section C) deliberately uses the raw browser History API
 * (`window.history.pushState`/`replaceState`) instead of `next/navigation`'s
 * `router.push`/`replace`. This page's Server Component reads `searchParams`
 * on every render, so a Next.js router-level navigation to a new
 * query-string would re-run the whole server-side search on EVERY keystroke
 * or click — a duplicate of the client-side search this component already
 * runs. Talking to `history` directly keeps the URL bookmarkable/shareable
 * and keeps browser Back/Forward working, without ever double-searching.
 * `popstate` (fired only by real Back/Forward, never by our own
 * pushState/replaceState calls) is how those two buttons are supported.
 */
export function InvestorSearchClient({
  initialResponse,
  photosById,
  initialUrlState,
}: {
  initialResponse: InvestorSearchResponse;
  photosById: Record<string, PropertyPhoto[]>;
  initialUrlState: SearchUrlState;
}) {
  const pathname = usePathname();

  const [queryDraft, setQueryDraft] = useState(initialUrlState.query);
  const [strategy, setStrategy] = useState<InvestorSearchStrategy | undefined>(initialUrlState.strategy);
  const [sort, setSort] = useState<InvestorSearchSort>(initialUrlState.sort);
  const [viewMode, setViewMode] = useState<InvestorSearchViewMode>(initialUrlState.view);
  const [filterState, setFilterState] = useState<FilterFormState>(initialUrlState.filters);
  const [filterOverrides, setFilterOverrides] = useState<Partial<InvestorSearchCriteria>>(() =>
    criteriaOverridesFromUrlState(initialUrlState),
  );
  const [response, setResponse] = useState<InvestorSearchResponse>(initialResponse);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [quickViewRequestId, setQuickViewRequestId] = useState<string | undefined>(() =>
    resolveQuickViewPropertyId(
      initialUrlState.quickViewPropertyId,
      initialResponse.results.map((r) => r.property.id),
    ),
  );

  // Keeps Quick View honest against whatever the current result set actually
  // is — a property that a filter/search change (or a stale/edited URL) has
  // excluded is never left open. Reset synchronously during rendering
  // (comparing against the last-checked result set) rather than via
  // `setState` inside an effect, per React's guidance for state that needs
  // to react to another value changing — this also means a closed/excluded
  // property never springs back open if it later re-enters a result set,
  // since the reset is permanent, not re-derived fresh every render.
  const [resultsCheckedForQuickView, setResultsCheckedForQuickView] = useState(initialResponse.results);
  let quickViewId = quickViewRequestId;
  if (response.results !== resultsCheckedForQuickView) {
    setResultsCheckedForQuickView(response.results);
    if (quickViewId && !response.results.some((r) => r.property.id === quickViewId)) {
      quickViewId = undefined;
      setQuickViewRequestId(undefined);
    }
  }

  // Latest search-relevant state, read (not reacted to) by the popstate
  // handler below so it can tell whether a Back/Forward navigation actually
  // changed anything search-relevant, without needing to re-register the
  // listener — and therefore without a stale closure — on every change.
  // Refs may only be written outside of render, so this is kept current via
  // an effect rather than inline in the render body.
  const latestSearchStateRef = useRef({ query: queryDraft, strategy, sort, filters: filterState });
  useEffect(() => {
    latestSearchStateRef.current = { query: queryDraft, strategy, sort, filters: filterState };
  });

  function currentUrlState(overrides: Partial<SearchUrlState> = {}): SearchUrlState {
    return {
      query: queryDraft,
      strategy,
      sort,
      view: viewMode,
      filters: filterState,
      quickViewPropertyId: quickViewId,
      ...overrides,
    };
  }

  function syncUrl(state: SearchUrlState, mode: "push" | "replace") {
    const qs = buildSearchUrlParams(state).toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    if (mode === "push") {
      window.history.pushState(null, "", url);
    } else {
      window.history.replaceState(null, "", url);
    }
  }

  async function runSearch(params: SearchParams) {
    setStatus("loading");
    try {
      const next = await runInvestorSearch({
        query: params.query,
        strategy: params.strategy,
        sort: params.sort,
        criteriaOverrides: params.overrides,
      });
      setResponse(next);
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }

  // Browser Back/Forward restoration (Batch 3 section C; fixed in Batch 3A).
  // Only fires for a genuine history navigation — our own pushState/
  // replaceState calls above never trigger `popstate`, so this can never
  // cause a duplicate search from a single user action. A Back/Forward that
  // only toggles Quick View (the `qv` param) or view mode leaves every
  // search-relevant field unchanged, so it must not re-run the search —
  // `latestSearchStateRef` (kept current every render, above) lets this
  // mount-once listener compare against the live state without a stale
  // closure or needing to re-register itself on every state change.
  useEffect(() => {
    function handlePopState() {
      const restored = parseSearchUrlState(new URLSearchParams(window.location.search));
      const current = latestSearchStateRef.current;
      const searchRelevantChange =
        restored.query !== current.query ||
        restored.strategy !== current.strategy ||
        restored.sort !== current.sort ||
        JSON.stringify(restored.filters) !== JSON.stringify(current.filters);

      setQueryDraft(restored.query);
      setStrategy(restored.strategy);
      setSort(restored.sort);
      setViewMode(restored.view);
      setFilterState(restored.filters);
      const overrides = criteriaOverridesFromUrlState(restored);
      setFilterOverrides(overrides);
      // Optimistically restored; the render-time check above clears it again
      // if the restored search doesn't actually include this property.
      setQuickViewRequestId(restored.quickViewPropertyId);
      if (searchRelevantChange) {
        void runSearch({ query: restored.query, strategy: restored.strategy, sort: restored.sort, overrides });
      }
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Self-correcting: if the URL's `qv` param doesn't already match
  // `quickViewRequestId`, fixes it with a `replace` — always `replace`,
  // never `push`, since reaching this branch means the URL and state got
  // out of sync some other way (the only case in practice: the render-time
  // auto-invalidation above cleared the state without touching the URL). A
  // `push` here would add a spurious history entry, or — worse, if this runs
  // as a reaction to a Back/Forward navigation restoring an already-stale
  // `qv` — clobber the Forward stack. Every explicit, user-initiated change
  // (open, close, popstate) already updates state and URL together in the
  // same call, so this is a no-op immediately afterward. Only ever calls
  // `syncUrl`, never `setState`, so this can't cascade.
  useEffect(() => {
    const urlQuickViewId = parseSearchUrlState(new URLSearchParams(window.location.search)).quickViewPropertyId;
    if (urlQuickViewId !== quickViewRequestId) {
      syncUrl(currentUrlState({ quickViewPropertyId: quickViewRequestId }), "replace");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed only on quickViewRequestId; currentUrlState/syncUrl are plain functions redefined every render and would make this effect fire on every render if listed.
  }, [quickViewRequestId]);

  function handleSearchSubmit() {
    syncUrl(currentUrlState({ query: queryDraft }), "push");
    void runSearch({ query: queryDraft, strategy, sort, overrides: filterOverrides });
  }

  function handleClearSearch() {
    setQueryDraft("");
    syncUrl(currentUrlState({ query: "" }), "push");
    void runSearch({ query: "", strategy, sort, overrides: filterOverrides });
  }

  function handleStrategyChange(next: InvestorSearchStrategy | undefined) {
    setStrategy(next);
    syncUrl(currentUrlState({ strategy: next }), "push");
    void runSearch({ query: queryDraft, strategy: next, sort, overrides: filterOverrides });
  }

  function handleSortChange(next: InvestorSearchSort) {
    setSort(next);
    syncUrl(currentUrlState({ sort: next }), "push");
    const { sorted, notice } = sortResults(response.results, next);
    setResponse((prev) => ({ ...prev, sort: next, results: sorted, notices: mergeSortNotice(prev.notices, notice) }));
  }

  function handleViewModeChange(next: InvestorSearchViewMode) {
    setViewMode(next);
    syncUrl(currentUrlState({ view: next }), "push");
  }

  function handleFilterChange(nextState: FilterFormState, overrides: Partial<InvestorSearchCriteria>) {
    setFilterState(nextState);
    setFilterOverrides(overrides);
    syncUrl(currentUrlState({ filters: nextState }), "replace");
    void runSearch({ query: queryDraft, strategy, sort, overrides });
  }

  function handleOpenQuickView(propertyId: string) {
    setQuickViewRequestId(propertyId);
    syncUrl(currentUrlState({ quickViewPropertyId: propertyId }), "push");
  }

  function handleCloseQuickView() {
    // `push`, not `replace` — closing must add a new history entry (not
    // overwrite the "open" one) so Back returns to the open state and
    // Forward returns to this closed state. Escape and the close button
    // both call this same handler, so they're identical by construction.
    const triggerId = quickViewId ? `qv-trigger-${quickViewId}` : null;
    setQuickViewRequestId(undefined);
    syncUrl(currentUrlState({ quickViewPropertyId: undefined }), "push");
    if (triggerId) document.getElementById(triggerId)?.focus();
  }

  // Split view (Batch 4B section E): keeps the selected card visible when
  // selection changes via a marker click (or any other route into Quick
  // View) — "keep the selected card visible where practical". Only ever
  // scrolls, never touches search/URL state, so this can't cause a
  // duplicate search or any of the effects above to re-fire.
  useEffect(() => {
    if (!quickViewRequestId) return;
    // jsdom doesn't implement `scrollIntoView` at all (a known limitation,
    // not a bug here) — the extra optional-chained call keeps tests from
    // crashing on it while still calling the real method in a browser.
    document.getElementById(`qv-trigger-${quickViewRequestId}`)?.scrollIntoView?.({ block: "nearest" });
  }, [quickViewRequestId]);

  const resultCount = response.results.length;
  const quickViewResult = quickViewId ? response.results.find((r) => r.property.id === quickViewId) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <SearchInput value={queryDraft} onChange={setQueryDraft} onSubmit={handleSearchSubmit} onClear={handleClearSearch} />

      <StrategyQuickSelects selected={strategy} onSelect={handleStrategyChange} />

      <SearchNotices notices={response.notices} followUps={response.followUps} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_1fr]">
        <FilterPanel state={filterState} onChange={handleFilterChange} />

        <div className="flex flex-col gap-4">
          {/* Batch 2A section F: a bottom border gives the result-controls row its own clear band, separating it from the card grid below without adding a full boxed panel. */}
          <div className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-sm text-ink-600 dark:text-ink-400">
              {resultCount} {resultCount === 1 ? "property" : "properties"} found
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <SortControl value={sort} onChange={handleSortChange} />
              <ViewModeToggle value={viewMode} onChange={handleViewModeChange} />
            </div>
          </div>

          {status === "loading" && (
            <p role="status" className="text-sm text-ink-600 dark:text-ink-400">
              Searching…
            </p>
          )}

          {status === "error" && (
            <p role="alert" className="rounded-md border border-gold-500 bg-surface-muted px-4 py-3 text-sm text-navy-900 dark:text-white">
              Something went wrong running this search. Please try again.
            </p>
          )}

          {status !== "loading" && status !== "error" && resultCount === 0 && (
            <div
              role="status"
              className="rounded-md border border-border-subtle bg-surface-muted px-4 py-6 text-center text-sm text-ink-600 dark:text-ink-400"
            >
              No properties match your search yet. Try adjusting your filters, clearing the strategy, or broadening
              your search text.
            </div>
          )}

          {resultCount > 0 && (viewMode === "grid" || viewMode === "list") && (
            <ul className={viewMode === "grid" ? "grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3" : "flex flex-col gap-4"}>
              {response.results.map((result) => (
                <ResultCard
                  key={result.property.id}
                  result={result}
                  viewMode={viewMode}
                  photos={photosById[result.property.id] ?? []}
                  onOpenQuickView={handleOpenQuickView}
                />
              ))}
            </ul>
          )}

          {resultCount > 0 && viewMode === "map" && (
            <InvestorSearchMapLoader results={response.results} selectedPropertyId={quickViewId} onSelectProperty={handleOpenQuickView} />
          )}

          {/*
            Split view (Batch 4B section D/E): results and map together on
            desktop (side-by-side), stacked on small screens. Cards are
            forced to the compact "list" card layout regardless of the page
            view mode, since a full grid card would be too wide for a half
            column. Marker selection and Quick View share the same
            `quickViewId` state (passed to the map as `selectedPropertyId`),
            so there is exactly one selection concept, not a separate one
            for the map.
          */}
          {resultCount > 0 && viewMode === "split" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ul className="flex max-h-[600px] flex-col gap-4 overflow-y-auto lg:pr-1" aria-label="Search results list">
                {response.results.map((result) => (
                  <ResultCard
                    key={result.property.id}
                    result={result}
                    viewMode="list"
                    photos={photosById[result.property.id] ?? []}
                    onOpenQuickView={handleOpenQuickView}
                    isSelected={result.property.id === quickViewId}
                  />
                ))}
              </ul>
              <InvestorSearchMapLoader results={response.results} selectedPropertyId={quickViewId} onSelectProperty={handleOpenQuickView} />
            </div>
          )}
        </div>
      </div>

      {quickViewResult && <QuickViewPanel result={quickViewResult} onClose={handleCloseQuickView} />}
    </div>
  );
}
