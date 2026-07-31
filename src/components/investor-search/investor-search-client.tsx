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

/** Matches the `lg` breakpoint this page already uses to switch from a stacked to a side-by-side layout ([investor-search-client.tsx], `lg:grid-cols-[18rem_1fr]`) — "desktop" means the same thing for view-mode-default purposes as it does for layout purposes everywhere else on this page (Batch 5A-2, Finding 4). */
const DESKTOP_BREAKPOINT_QUERY = "(min-width: 1024px)";

/**
 * Batch 5A-2 (Finding 4: responsive default view). Shared by both the
 * initial-mount effect and the `popstate` handler below, so they can never
 * drift apart. An explicit, valid `view` always wins; otherwise resolves
 * responsively — Split at 1024px or wider, Grid below it. Never touches the
 * URL and never triggers a search; purely a display-state decision.
 */
function resolveViewMode(explicitView: InvestorSearchViewMode | undefined): InvestorSearchViewMode {
  if (explicitView) return explicitView;
  return window.matchMedia(DESKTOP_BREAKPOINT_QUERY).matches ? "split" : "grid";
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
  // Batch 5A-3 (Finding 1): tracks whether the CURRENT `viewMode` came from an
  // explicit user choice (a click, or an explicit `view` param that was
  // restored) versus the responsive resolver — kept as real state, separate
  // from `viewMode` itself, since the two need to vary independently
  // (an explicit Grid choice and a responsively-resolved Grid look identical
  // in `viewMode` alone, but must behave differently when writing the URL).
  const [viewModeExplicit, setViewModeExplicit] = useState<boolean>(initialUrlState.viewExplicit);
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

  // Batch 5A-1a: set (via `setState` during render, same sanctioned pattern
  // as `setQuickViewRequestId(undefined)` just below — refs may only be
  // written outside of render, so this can't be a ref) by the render-time
  // auto-invalidation when it closes Quick View on its own — never via
  // `handleCloseQuickView`, so it wouldn't otherwise get any focus
  // restoration at all. Consumed by the effect further down.
  const [autoClosedFocusFallbackPending, setAutoClosedFocusFallbackPending] = useState(false);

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
      // Batch 5A-1a: the property leaving the result set always removes its
      // card/marker too, so the exact trigger is never still in the DOM by
      // the time the effect below runs — it always falls back to the
      // view-mode toggle.
      setAutoClosedFocusFallbackPending(true);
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

  // Batch 5A-1a (stale search responses): `runSearch` centralizes its own
  // request identity here — it increments and captures this itself as the
  // first thing it does, rather than trusting every dispatch site to
  // remember to bump it. A resolution only ever applies if it's still the
  // most recently DISPATCHED request, regardless of resolution order.
  const searchRequestIdRef = useRef(0);
  // The sort a resolving search should apply, read at resolution time —
  // never a `sort` value closed over when the search was dispatched. Kept
  // current synchronously inside `handleSortChange` itself (the primary,
  // load-bearing mechanism) with this effect as a defensive backstop for
  // `sort`'s initial value and any other path that might change it.
  const latestSortRef = useRef(sort);
  useEffect(() => {
    latestSortRef.current = sort;
  });
  // Batch 5A-1a (marker/card focus restoration): the exact DOM element that
  // opened the currently-open Quick View — a card's "Quick view" button or a
  // map marker button — captured at click time so `handleCloseQuickView` can
  // restore focus to the SAME element that triggered it, not a guessed id.
  const lastQuickViewTriggerRef = useRef<HTMLElement | null>(null);

  function currentUrlState(overrides: Partial<SearchUrlState> = {}): SearchUrlState {
    return {
      query: queryDraft,
      strategy,
      sort,
      view: viewMode,
      // Batch 5A-3 (Finding 1): the real explicitness of the CURRENT
      // `viewMode` — `buildSearchUrlParams` reads this to decide whether to
      // write `view` at all, so a responsively-resolved mode must never be
      // reported as explicit here (it would otherwise get written to the URL
      // by the next unrelated `syncUrl` call), and an explicit choice
      // (including Grid) must always be.
      viewExplicit: viewModeExplicit,
      filters: filterState,
      quickViewPropertyId: quickViewId,
      ...overrides,
    };
  }

  function syncUrl(state: SearchUrlState, mode: "push" | "replace", historyState: unknown = null) {
    const qs = buildSearchUrlParams(state).toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    if (mode === "push") {
      window.history.pushState(historyState, "", url);
    } else {
      window.history.replaceState(historyState, "", url);
    }
  }

  /** Batch 5A-1a (focus restoration): the always-present, currently-active view-mode button — used when the exact trigger that opened Quick View is no longer in the DOM (removed by filtering, a search change, a view change, or the result leaving the set entirely). */
  function focusFallbackTarget() {
    document.querySelector<HTMLElement>('#investor-search-view-mode-toggle button[aria-pressed="true"]')?.focus();
  }

  async function runSearch(params: SearchParams) {
    const requestId = ++searchRequestIdRef.current;
    setStatus("loading");
    try {
      const next = await runInvestorSearch({
        query: params.query,
        strategy: params.strategy,
        sort: params.sort,
        criteriaOverrides: params.overrides,
      });
      if (searchRequestIdRef.current !== requestId) return; // a newer request has since been dispatched — discard this stale response
      const liveSort = latestSortRef.current;
      const { sorted, notice } = sortResults(next.results, liveSort);
      setResponse({ ...next, sort: liveSort, results: sorted, notices: mergeSortNotice(next.notices, notice) });
      setStatus("idle");
    } catch {
      if (searchRequestIdRef.current !== requestId) return; // a newer request has since been dispatched — a stale rejection must never override its outcome
      setStatus("error");
    }
  }

  // Batch 5A-2 (Finding 4: responsive default view). Resolves the responsive
  // default exactly once, on mount, using the viewport width at that moment
  // — an EXPLICIT empty dependency array, not the no-array pattern used for
  // effects that should stay current every render (like the `latestSortRef`
  // backstop above) — a `useEffect` with no dependency array at all runs
  // after every render, which would be wrong for a "resolve once" effect.
  // Only fires when the initial URL had no explicit `view` value; server
  // render and the very first client paint always use "grid" (no viewport
  // signal exists server-side — a React hydration requirement), so this is
  // what actually switches a desktop-width visitor to Split shortly after
  // first paint. `useEffect` runs AFTER the browser has already painted, so
  // that one brief Grid-layout paint is a known, accepted tradeoff, not
  // something this effect can avoid. Never written back to the URL, and
  // never triggers a search — see `resolveViewMode`'s own doc comment.
  useEffect(() => {
    if (initialUrlState.viewExplicit) return;
    // Deferred, not called synchronously in the effect body — this
    // project's lint config flags direct setState calls there
    // (react-hooks/set-state-in-effect).
    queueMicrotask(() => {
      setViewMode(resolveViewMode(undefined));
      // Batch 5A-3 (Finding 1): already `false` from the initial-state
      // initializer in this branch (reaching here requires
      // `initialUrlState.viewExplicit` to be falsy) — set again explicitly
      // so this effect's intent doesn't depend on that coincidence.
      setViewModeExplicit(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally mount-once; `initialUrlState` is set once at page load and never expected to change identity across this component's lifetime.
  }, []);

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

      // Batch 5A-3 (Finding 2): assigned synchronously, before any state
      // update or search dispatch below — a search resolving concurrently
      // (reading `latestSortRef` at resolution time), or a second `popstate`
      // arriving before this one's render/effects commit (reading
      // `latestSearchStateRef` to compute its own `searchRelevantChange`),
      // must see the just-restored values immediately, not whenever React
      // gets around to committing the no-deps-array backstop effects above.
      latestSortRef.current = restored.sort;
      latestSearchStateRef.current = {
        query: restored.query,
        strategy: restored.strategy,
        sort: restored.sort,
        filters: restored.filters,
      };

      setQueryDraft(restored.query);
      setStrategy(restored.strategy);
      setSort(restored.sort);
      // Batch 5A-2 (Finding 4): an explicit, valid `view` in the restored URL
      // always wins; otherwise the SAME resolver the initial-mount effect
      // uses decides responsively — a Back/Forward navigation onto a no-view
      // URL must resolve the current responsive default, not hard-fall-back
      // to Grid regardless of viewport width the way `restored.view` alone
      // would (it always collapses to the DEFAULT_SEARCH_URL_STATE default).
      setViewMode(resolveViewMode(restored.viewExplicit ? restored.view : undefined));
      // Batch 5A-3 (Finding 1): mirrors the resolution above — an explicit
      // restored `view` stays marked explicit, a missing/invalid one stays
      // non-explicit, exactly matching `restored.viewExplicit` either way.
      setViewModeExplicit(restored.viewExplicit);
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
    // Assigned synchronously, before any state update — a search resolving
    // concurrently must read the user's true latest intent the instant it's
    // known, not whenever React gets around to committing the backstop
    // effect above (Batch 5A-1a, requirement 3).
    latestSortRef.current = next;
    setSort(next);
    syncUrl(currentUrlState({ sort: next }), "push");
    const { sorted, notice } = sortResults(response.results, next);
    setResponse((prev) => ({ ...prev, sort: next, results: sorted, notices: mergeSortNotice(prev.notices, notice) }));
  }

  function handleViewModeChange(next: InvestorSearchViewMode) {
    setViewMode(next);
    // Batch 5A-3 (Finding 1): any explicit click — including Grid, which is
    // otherwise indistinguishable from the untouched default — is marked
    // explicit and therefore always written to the URL below.
    setViewModeExplicit(true);
    syncUrl(currentUrlState({ view: next, viewExplicit: true }), "push");
  }

  function handleFilterChange(nextState: FilterFormState, overrides: Partial<InvestorSearchCriteria>) {
    setFilterState(nextState);
    setFilterOverrides(overrides);
    syncUrl(currentUrlState({ filters: nextState }), "replace");
    void runSearch({ query: queryDraft, strategy, sort, overrides });
  }

  function handleOpenQuickView(propertyId: string, triggerElement?: HTMLElement) {
    // Batch 5A-1a (focus restoration): remembers the exact element that was
    // clicked/activated — a card's "Quick view" button OR a map marker
    // button — so closing can restore focus to that SAME element rather
    // than guessing a card-only id that doesn't exist in Map view.
    lastQuickViewTriggerRef.current = triggerElement ?? null;
    setQuickViewRequestId(propertyId);
    // Batch 5A-1a (Quick View history): tags this entry so a later explicit
    // close can tell "I'm standing on the exact entry my own open pushed"
    // from every other case (a directly-loaded/shared `?qv=` URL, or an
    // entry restored via Back/Forward that this session didn't push itself).
    syncUrl(currentUrlState({ quickViewPropertyId: propertyId }), "push", { investorSearchQuickView: { propertyId } });
  }

  function handleCloseQuickView() {
    // Batch 5A-1a (Quick View history): `history.back()` does NOT remove or
    // shorten the history stack — it only moves the current position back to
    // the entry that existed before Quick View opened. The tagged "open"
    // entry keeps existing and remains reachable via Forward. This is only
    // safe to do when the browser's current position is standing on the
    // exact entry our own `handleOpenQuickView` pushed for THIS property —
    // otherwise (a directly-loaded/shared URL, or a Back/Forward-restored
    // entry this session never pushed) there is no "previous, closed" entry
    // of ours to move back to, so a plain `replaceState` drops `qv` instead.
    const currentEntryMarker = window.history.state?.investorSearchQuickView as { propertyId?: string } | undefined;
    const isOwnTaggedEntry = quickViewId != null && currentEntryMarker?.propertyId === quickViewId;
    const trigger = lastQuickViewTriggerRef.current;

    if (isOwnTaggedEntry) {
      // The existing `popstate` handler is the SOLE thing that clears
      // `quickViewRequestId` in this branch — calling `setQuickViewRequestId`
      // synchronously here too would race against (and could double-apply
      // ahead of) the state that `popstate` restores once `back()` fires.
      window.history.back();
    } else {
      setQuickViewRequestId(undefined);
      syncUrl(currentUrlState({ quickViewPropertyId: undefined }), "replace");
    }

    if (trigger && document.body.contains(trigger)) {
      trigger.focus();
    } else {
      focusFallbackTarget();
    }
  }

  // Batch 5A-1a: the render-time auto-invalidation above never goes through
  // `handleCloseQuickView`, so it would otherwise silently drop focus
  // wherever the browser happens to leave it once the dialog's DOM is gone
  // (typically `document.body`). A property leaving the result set always
  // removes its card/marker too, so the stored trigger is never still
  // mounted here — this always falls back to the view-mode toggle.
  useEffect(() => {
    if (!autoClosedFocusFallbackPending) return;
    const trigger = lastQuickViewTriggerRef.current;
    if (trigger && document.body.contains(trigger)) {
      trigger.focus();
    } else {
      focusFallbackTarget();
    }
    // Deferred, not called synchronously in the effect body — this
    // project's lint config flags that (react-hooks/set-state-in-effect),
    // same pattern as `investor-search-map.tsx`'s constructor-failure catch.
    queueMicrotask(() => setAutoClosedFocusFallbackPending(false));
  }, [autoClosedFocusFallbackPending]);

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
