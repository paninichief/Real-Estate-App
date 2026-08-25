import type { InvestorOccupancyFilter, InvestorSearchCriteria } from "@/types/investor-search";
import type { PropertyType } from "@/types/property";
import { PROPERTY_TYPE_FILTER_LABELS } from "./labels";

/**
 * Pure filter-value logic shared between `FilterPanel` (the client-rendered
 * form) and `search-url-state.ts` (URL <-> state parsing, used both
 * server-side in `page.tsx` and client-side for browser back/forward
 * restoration — Milestone 4 Part 2 Batch 3). No "use client" directive here
 * on purpose: nothing in this file uses React state/hooks, so it's safe to
 * import from a Server Component. Extracted from `filter-panel.tsx` — same
 * behavior, not a new implementation.
 */

export interface FilterFormState {
  minPrice: string;
  maxPrice: string;
  bedrooms: string;
  bathrooms: string;
  propertyType: PropertyType | "";
  unitCount: string;
  occupancy: InvestorOccupancyFilter | "";
  minMonthlyCashFlow: string;
  minCapRatePercent: string;
  minCashOnCashReturnPercent: string;
  minInvestorScore: string;
}

export const EMPTY_FILTERS: FilterFormState = {
  minPrice: "",
  maxPrice: "",
  bedrooms: "",
  bathrooms: "",
  propertyType: "",
  unitCount: "",
  occupancy: "",
  minMonthlyCashFlow: "",
  minCapRatePercent: "",
  minCashOnCashReturnPercent: "",
  minInvestorScore: "",
};

export interface NumericFieldSpec {
  key: keyof FilterFormState;
  label: string;
  min?: number;
  max?: number;
}

export const NUMERIC_FIELDS: NumericFieldSpec[] = [
  { key: "minPrice", label: "Minimum price ($)", min: 0 },
  { key: "maxPrice", label: "Maximum price ($)", min: 0 },
  { key: "bedrooms", label: "Minimum bedrooms", min: 0 },
  { key: "bathrooms", label: "Minimum bathrooms", min: 0 },
  { key: "unitCount", label: "Unit count", min: 1, max: 4 },
  { key: "minMonthlyCashFlow", label: "Minimum monthly cash flow ($)" },
  { key: "minCapRatePercent", label: "Minimum cap rate (%)", min: 0 },
  { key: "minCashOnCashReturnPercent", label: "Minimum cash-on-cash return (%)", min: 0 },
  { key: "minInvestorScore", label: "Minimum overall investor score", min: 0, max: 100 },
];

export const PROPERTY_TYPE_OPTIONS = Object.keys(PROPERTY_TYPE_FILTER_LABELS) as Exclude<PropertyType, "unknown">[];

/**
 * A field left blank must stay unset (never coerced to 0), and an invalid
 * entry (non-numeric, or outside the field's plausible range) is reported
 * inline and simply excluded from the resulting criteria overrides — it
 * never blocks the other, valid filters from applying.
 */
export function validateNumber(raw: string, spec: NumericFieldSpec): { value: number | undefined; error: string | undefined } {
  if (raw.trim() === "") return { value: undefined, error: undefined };
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return { value: undefined, error: "Enter a valid number." };
  if (spec.min !== undefined && parsed < spec.min) return { value: undefined, error: `Must be ${spec.min} or greater.` };
  if (spec.max !== undefined && parsed > spec.max) return { value: undefined, error: `Must be ${spec.max} or less.` };
  return { value: parsed, error: undefined };
}

export function buildOverrides(state: FilterFormState): Partial<InvestorSearchCriteria> {
  const overrides: Partial<InvestorSearchCriteria> = {};

  for (const spec of NUMERIC_FIELDS) {
    const { value } = validateNumber(state[spec.key], spec);
    if (value === undefined) continue;
    if (spec.key === "bedrooms") overrides.bedrooms = value;
    else if (spec.key === "bathrooms") overrides.bathrooms = value;
    else if (spec.key === "minPrice") overrides.minPrice = value;
    else if (spec.key === "maxPrice") overrides.maxPrice = value;
    else if (spec.key === "unitCount") overrides.unitCount = value;
    else if (spec.key === "minMonthlyCashFlow") overrides.minMonthlyCashFlow = value;
    else if (spec.key === "minCapRatePercent") overrides.minCapRatePercent = value;
    else if (spec.key === "minCashOnCashReturnPercent") overrides.minCashOnCashReturnPercent = value;
    else if (spec.key === "minInvestorScore") overrides.minInvestorScore = value;
  }

  if (state.propertyType !== "") overrides.propertyType = state.propertyType;
  if (state.occupancy !== "") overrides.occupancy = state.occupancy;

  return overrides;
}
