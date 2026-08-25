import type { InvestorSearchCriteria, InvestorSearchSort, InvestorSearchStrategy, InvestorSearchViewMode } from "@/types/investor-search";
import { STRATEGY_DEFINITIONS } from "@/lib/investor-search/strategies";
import { SORT_LABELS } from "./labels";
import { EMPTY_FILTERS, PROPERTY_TYPE_OPTIONS, buildOverrides, type FilterFormState } from "./filter-values";

/**
 * URL <-> Investor Search state, shared between the server (`page.tsx`,
 * restoring on first load/reload/shared link) and the client
 * (`investor-search-client.tsx`, restoring on browser back/forward) —
 * Milestone 4 Part 2 Batch 3, section C. No "use client" directive: every
 * export here is a pure function/value, safe to import from a Server
 * Component.
 *
 * Every parameter is either free-text search wording the user typed
 * themselves, or a value drawn from a small closed enum/number — never a
 * secret or anything user-account-specific.
 *
 * Parameter names (concise, documented):
 *   q            — the written search query (rawQuery)
 *   strategy     — one of the 8 InvestorSearchStrategy keys
 *   sort         — one of the 9 InvestorSearchSort keys
 *   view         — "grid" | "list" | "map" | "split"
 *   minPrice, maxPrice, beds, baths, type, units, occupancy,
 *   minCashFlow, minCapRate, minCoc, minScore — 1:1 with FilterFormState
 *   qv           — the property id Quick View currently has open
 *
 * Any value that isn't recognized (wrong enum member, non-numeric filter
 * text, an unknown key) is silently dropped in favor of the default — never
 * passed through into search criteria or component state.
 */

const PARAM = {
  query: "q",
  strategy: "strategy",
  sort: "sort",
  view: "view",
  minPrice: "minPrice",
  maxPrice: "maxPrice",
  bedrooms: "beds",
  bathrooms: "baths",
  propertyType: "type",
  unitCount: "units",
  occupancy: "occupancy",
  minMonthlyCashFlow: "minCashFlow",
  minCapRatePercent: "minCapRate",
  minCashOnCashReturnPercent: "minCoc",
  minInvestorScore: "minScore",
  quickView: "qv",
} as const;

const VALID_STRATEGIES = new Set<string>(Object.keys(STRATEGY_DEFINITIONS));
const VALID_SORTS = new Set<string>(Object.keys(SORT_LABELS));
const VALID_VIEW_MODES = new Set<string>(["grid", "list", "map", "split"]);
const VALID_PROPERTY_TYPES = new Set<string>(PROPERTY_TYPE_OPTIONS);
const VALID_OCCUPANCY = new Set<string>(["occupied", "vacant"]);

export interface SearchUrlState {
  query: string;
  strategy: InvestorSearchStrategy | undefined;
  sort: InvestorSearchSort;
  view: InvestorSearchViewMode;
  /**
   * Batch 5A-2 (Finding 4: responsive default view). True only when this
   * specific URL named a valid `view` value explicitly — `parseSearchUrlState`
   * collapses both "absent" and "invalid" into the same `view: "grid"`
   * default with no way to tell them apart from "the user explicitly chose
   * Grid," so this flag is what lets the responsive-default resolver (in
   * `investor-search-client.tsx`) distinguish "no opinion, resolve
   * responsively" from "an explicit value that must always win."
   */
  viewExplicit: boolean;
  filters: FilterFormState;
  /** The property id Quick View should show, or undefined when closed. Not yet validated against any actual result set — see `resolveQuickViewPropertyId`. */
  quickViewPropertyId: string | undefined;
}

export const DEFAULT_SEARCH_URL_STATE: SearchUrlState = {
  query: "",
  strategy: undefined,
  sort: "best_match",
  view: "grid",
  viewExplicit: false,
  filters: EMPTY_FILTERS,
  quickViewPropertyId: undefined,
};

/** Accepts the raw string only when it parses as a finite number — non-numeric garbage falls back to "" (unset), exactly like a blank filter field. Out-of-range values (e.g. a unit count of 999) are intentionally NOT rejected here; `buildOverrides`/`validateNumber` (filter-values.ts) already excludes them from actual search criteria, the same single validation path a manually-typed value goes through. */
function readNumericFilterParam(params: URLSearchParams, key: string): string {
  const raw = params.get(key);
  if (raw === null) return "";
  return Number.isFinite(Number(raw)) ? raw : "";
}

export function parseSearchUrlState(params: URLSearchParams): SearchUrlState {
  const strategyRaw = params.get(PARAM.strategy);
  const strategy = strategyRaw && VALID_STRATEGIES.has(strategyRaw) ? (strategyRaw as InvestorSearchStrategy) : undefined;

  const sortRaw = params.get(PARAM.sort);
  const sort = sortRaw && VALID_SORTS.has(sortRaw) ? (sortRaw as InvestorSearchSort) : DEFAULT_SEARCH_URL_STATE.sort;

  const viewRaw = params.get(PARAM.view);
  const viewExplicit = viewRaw !== null && VALID_VIEW_MODES.has(viewRaw);
  const view = viewExplicit ? (viewRaw as InvestorSearchViewMode) : DEFAULT_SEARCH_URL_STATE.view;

  const propertyTypeRaw = params.get(PARAM.propertyType);
  const propertyType: FilterFormState["propertyType"] =
    propertyTypeRaw && VALID_PROPERTY_TYPES.has(propertyTypeRaw) ? (propertyTypeRaw as FilterFormState["propertyType"]) : "";

  const occupancyRaw = params.get(PARAM.occupancy);
  const occupancy: FilterFormState["occupancy"] =
    occupancyRaw && VALID_OCCUPANCY.has(occupancyRaw) ? (occupancyRaw as FilterFormState["occupancy"]) : "";

  const filters: FilterFormState = {
    minPrice: readNumericFilterParam(params, PARAM.minPrice),
    maxPrice: readNumericFilterParam(params, PARAM.maxPrice),
    bedrooms: readNumericFilterParam(params, PARAM.bedrooms),
    bathrooms: readNumericFilterParam(params, PARAM.bathrooms),
    propertyType,
    unitCount: readNumericFilterParam(params, PARAM.unitCount),
    occupancy,
    minMonthlyCashFlow: readNumericFilterParam(params, PARAM.minMonthlyCashFlow),
    minCapRatePercent: readNumericFilterParam(params, PARAM.minCapRatePercent),
    minCashOnCashReturnPercent: readNumericFilterParam(params, PARAM.minCashOnCashReturnPercent),
    minInvestorScore: readNumericFilterParam(params, PARAM.minInvestorScore),
  };

  return {
    query: params.get(PARAM.query) ?? DEFAULT_SEARCH_URL_STATE.query,
    strategy,
    sort,
    view,
    viewExplicit,
    filters,
    quickViewPropertyId: params.get(PARAM.quickView) ?? undefined,
  };
}

/** Omits every field left at its default so the URL stays clean for a broad/default search. */
export function buildSearchUrlParams(state: SearchUrlState): URLSearchParams {
  const params = new URLSearchParams();

  if (state.query.trim() !== "") params.set(PARAM.query, state.query);
  if (state.strategy) params.set(PARAM.strategy, state.strategy);
  if (state.sort !== DEFAULT_SEARCH_URL_STATE.sort) params.set(PARAM.sort, state.sort);
  // Batch 5A-3 (Finding 1): written whenever this view was an explicit
  // choice (including an explicit "grid", which is otherwise indistinguishable
  // from the untouched default) and withheld whenever it's a viewport-driven
  // responsive resolution — not `state.view !== DEFAULT_SEARCH_URL_STATE.view`,
  // which conflated the two and both wrote a responsively-resolved Split to
  // the URL on the next unrelated sync AND silently dropped an explicit Grid.
  if (state.viewExplicit) params.set(PARAM.view, state.view);

  const f = state.filters;
  if (f.minPrice !== "") params.set(PARAM.minPrice, f.minPrice);
  if (f.maxPrice !== "") params.set(PARAM.maxPrice, f.maxPrice);
  if (f.bedrooms !== "") params.set(PARAM.bedrooms, f.bedrooms);
  if (f.bathrooms !== "") params.set(PARAM.bathrooms, f.bathrooms);
  if (f.propertyType !== "") params.set(PARAM.propertyType, f.propertyType);
  if (f.unitCount !== "") params.set(PARAM.unitCount, f.unitCount);
  if (f.occupancy !== "") params.set(PARAM.occupancy, f.occupancy);
  if (f.minMonthlyCashFlow !== "") params.set(PARAM.minMonthlyCashFlow, f.minMonthlyCashFlow);
  if (f.minCapRatePercent !== "") params.set(PARAM.minCapRatePercent, f.minCapRatePercent);
  if (f.minCashOnCashReturnPercent !== "") params.set(PARAM.minCashOnCashReturnPercent, f.minCashOnCashReturnPercent);
  if (f.minInvestorScore !== "") params.set(PARAM.minInvestorScore, f.minInvestorScore);

  if (state.quickViewPropertyId) params.set(PARAM.quickView, state.quickViewPropertyId);

  return params;
}

/** Reuses the exact same validated merge `FilterPanel` itself uses — never a second, independent notion of what a valid filter value is. */
export function criteriaOverridesFromUrlState(state: SearchUrlState): Partial<InvestorSearchCriteria> {
  return buildOverrides(state.filters);
}

/** A Quick View id is only ever honored when it names a property actually present in the current result set — an id from a stale/edited URL safely resolves to "closed" rather than erroring. */
export function resolveQuickViewPropertyId(id: string | undefined, resultPropertyIds: readonly string[]): string | undefined {
  if (!id) return undefined;
  return resultPropertyIds.includes(id) ? id : undefined;
}
