"use client";

import { useId, useState } from "react";
import type { InvestorOccupancyFilter, InvestorSearchCriteria } from "@/types/investor-search";
import type { PropertyType } from "@/types/property";
import { PROPERTY_TYPE_FILTER_LABELS } from "./labels";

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

interface NumericFieldSpec {
  key: keyof FilterFormState;
  label: string;
  min?: number;
  max?: number;
}

const NUMERIC_FIELDS: NumericFieldSpec[] = [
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

const PROPERTY_TYPE_OPTIONS = Object.keys(PROPERTY_TYPE_FILTER_LABELS) as Exclude<PropertyType, "unknown">[];

/**
 * A field left blank must stay unset (never coerced to 0), and an invalid
 * entry (non-numeric, or outside the field's plausible range) is reported
 * inline and simply excluded from the resulting criteria overrides — it
 * never blocks the other, valid filters from applying.
 */
function validateNumber(raw: string, spec: NumericFieldSpec): { value: number | undefined; error: string | undefined } {
  if (raw.trim() === "") return { value: undefined, error: undefined };
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return { value: undefined, error: "Enter a valid number." };
  if (spec.min !== undefined && parsed < spec.min) return { value: undefined, error: `Must be ${spec.min} or greater.` };
  if (spec.max !== undefined && parsed > spec.max) return { value: undefined, error: `Must be ${spec.max} or less.` };
  return { value: parsed, error: undefined };
}

function buildOverrides(state: FilterFormState): Partial<InvestorSearchCriteria> {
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

/**
 * Structured filter controls (Milestone 4 Part 2 Batch 2, section D). Every
 * control only ever produces a plain `Partial<InvestorSearchCriteria>`
 * overlay — the actual filtering happens entirely inside the approved search
 * engine (`applyCriteriaOverrides` + `evaluateCriteriaForProperty`); this
 * component never re-implements a filter predicate itself. Occupancy-
 * percentage and real Section 8 verification are intentionally not offered
 * here — neither is a supported hard filter.
 */
export function FilterPanel({
  state,
  onChange,
}: {
  state: FilterFormState;
  onChange: (state: FilterFormState, overrides: Partial<InvestorSearchCriteria>) => void;
}) {
  const [errors, setErrors] = useState<Partial<Record<keyof FilterFormState, string>>>({});
  const idPrefix = useId();

  function update(next: FilterFormState) {
    const nextErrors: Partial<Record<keyof FilterFormState, string>> = {};
    for (const spec of NUMERIC_FIELDS) {
      const { error } = validateNumber(next[spec.key], spec);
      if (error) nextErrors[spec.key] = error;
    }
    setErrors(nextErrors);
    onChange(next, buildOverrides(next));
  }

  function reset() {
    setErrors({});
    onChange(EMPTY_FILTERS, {});
  }

  return (
    // Batch 2A section B: a clear panel boundary + subtle background separates
    // filters from the result cards at a glance. Fields stay a SINGLE column —
    // this panel lives in a fixed ~18rem sidebar track on desktop (see
    // investor-search-client.tsx), so a viewport-driven `sm:grid-cols-2` was
    // squeezing labels like "Minimum cash-on-cash return (%)" into columns far
    // narrower than the sidebar itself, causing awkward mid-word wrapping.
    <fieldset
      aria-label="Filters"
      className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface-muted p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <legend className="font-display text-lg font-semibold text-navy-900 dark:text-white">Filters</legend>
        <button
          type="button"
          onClick={reset}
          className="text-sm font-medium text-ink-600 underline hover:text-navy-900 dark:text-ink-400 dark:hover:text-white"
        >
          Reset filters
        </button>
      </div>

      <div className="flex flex-col gap-4">
        {NUMERIC_FIELDS.map((spec) => {
          const fieldId = `${idPrefix}-${spec.key}`;
          const errorId = `${fieldId}-error`;
          const error = errors[spec.key];
          return (
            <div key={spec.key}>
              <label htmlFor={fieldId} className="block text-xs font-medium uppercase tracking-wide text-ink-400">
                {spec.label}
              </label>
              <input
                id={fieldId}
                type="text"
                inputMode="decimal"
                value={state[spec.key]}
                onChange={(event) => update({ ...state, [spec.key]: event.target.value })}
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? errorId : undefined}
                className="mt-1 w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500 dark:text-white"
              />
              {error && (
                <p id={errorId} role="alert" className="mt-1 text-xs text-gold-600 dark:text-gold-400">
                  {error}
                </p>
              )}
            </div>
          );
        })}

        <div>
          <label htmlFor={`${idPrefix}-propertyType`} className="block text-xs font-medium uppercase tracking-wide text-ink-400">
            Property type
          </label>
          <select
            id={`${idPrefix}-propertyType`}
            value={state.propertyType}
            onChange={(event) => update({ ...state, propertyType: event.target.value as PropertyType | "" })}
            className="mt-1 w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500 dark:text-white"
          >
            <option value="">Any</option>
            {PROPERTY_TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>
                {PROPERTY_TYPE_FILTER_LABELS[type]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-occupancy`} className="block text-xs font-medium uppercase tracking-wide text-ink-400">
            Occupancy
          </label>
          <select
            id={`${idPrefix}-occupancy`}
            value={state.occupancy}
            onChange={(event) => update({ ...state, occupancy: event.target.value as InvestorOccupancyFilter | "" })}
            className="mt-1 w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500 dark:text-white"
          >
            <option value="">Any</option>
            <option value="occupied">Tenant occupied</option>
            <option value="vacant">Vacant</option>
          </select>
        </div>
      </div>
    </fieldset>
  );
}
