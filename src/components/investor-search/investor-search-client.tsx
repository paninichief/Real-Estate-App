"use client";

import { useState } from "react";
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
import { FilterPanel, EMPTY_FILTERS, type FilterFormState } from "./filter-panel";
import { SortControl } from "./sort-control";
import { ViewModeToggle } from "./view-mode-toggle";
import { SearchNotices } from "./search-notices";
import { ResultCard } from "./result-card";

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
 * Owns all Investor Search page interactivity (Milestone 4 Part 2 Batch 2).
 * Every result on screen comes from the approved, deterministic
 * `searchInvestorProperties` engine (or, for a sort-only change, the
 * approved `sortResults` re-sort of the results already on screen) — this
 * component never fabricates a result, never calls a live API, and never
 * calls an AI model.
 */
export function InvestorSearchClient({
  initialResponse,
  photosById,
}: {
  initialResponse: InvestorSearchResponse;
  photosById: Record<string, PropertyPhoto[]>;
}) {
  const [queryDraft, setQueryDraft] = useState("");
  const [strategy, setStrategy] = useState<InvestorSearchStrategy | undefined>(undefined);
  const [sort, setSort] = useState<InvestorSearchSort>("best_match");
  const [viewMode, setViewMode] = useState<InvestorSearchViewMode>("grid");
  const [filterState, setFilterState] = useState<FilterFormState>(EMPTY_FILTERS);
  const [response, setResponse] = useState<InvestorSearchResponse>(initialResponse);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");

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

  const [filterOverrides, setFilterOverrides] = useState<Partial<InvestorSearchCriteria>>({});

  function handleSearchSubmit() {
    void runSearch({ query: queryDraft, strategy, sort, overrides: filterOverrides });
  }

  function handleClearSearch() {
    setQueryDraft("");
    void runSearch({ query: "", strategy, sort, overrides: filterOverrides });
  }

  function handleStrategyChange(next: InvestorSearchStrategy | undefined) {
    setStrategy(next);
    void runSearch({ query: queryDraft, strategy: next, sort, overrides: filterOverrides });
  }

  function handleSortChange(next: InvestorSearchSort) {
    setSort(next);
    const { sorted, notice } = sortResults(response.results, next);
    setResponse((prev) => ({ ...prev, sort: next, results: sorted, notices: mergeSortNotice(prev.notices, notice) }));
  }

  function handleFilterChange(nextState: FilterFormState, overrides: Partial<InvestorSearchCriteria>) {
    setFilterState(nextState);
    setFilterOverrides(overrides);
    void runSearch({ query: queryDraft, strategy, sort, overrides });
  }

  const resultCount = response.results.length;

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
              <ViewModeToggle value={viewMode} onChange={setViewMode} />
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

          {resultCount > 0 && (
            <ul
              className={
                viewMode === "grid"
                  ? "grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3"
                  : "flex flex-col gap-4"
              }
            >
              {response.results.map((result) => (
                <ResultCard
                  key={result.property.id}
                  result={result}
                  viewMode={viewMode}
                  photos={photosById[result.property.id] ?? []}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
