import type { PropertyCondition, PropertyFact } from "@/types/property";
import { FACT_STATUS_LABELS } from "@/lib/property-data/labels";
import { StatusPill } from "@/components/investor-search/status-pill";

const PROPERTY_CONDITION_LABELS: Record<PropertyCondition, string> = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
};

export const PROPERTY_CONDITION_SCOPE_NOTE =
  "This reflects the property's reported condition only — repair needs, inspection results, and renovation costs are not evaluated here.";

export interface PropertyConditionSectionProps {
  /** `NormalizedProperty.condition` is optional at the type level (a future provider could omit it entirely), though `MockFixtureAdapter` always supplies a "not_available" fact by default when a fixture doesn't report one. */
  condition: PropertyFact<PropertyCondition> | undefined;
}

/** Property Condition section (Milestone 4 Part 3, CP3) — the existing `condition` fact only, never an inferred repair/inspection/renovation conclusion. */
export function PropertyConditionSection({ condition }: PropertyConditionSectionProps) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      {condition?.value != null ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="font-semibold text-navy-900 dark:text-white">{PROPERTY_CONDITION_LABELS[condition.value]}</span>
          <StatusPill>{FACT_STATUS_LABELS[condition.provenance.status]}</StatusPill>
        </span>
      ) : (
        <span className="text-ink-600 dark:text-ink-400">Not available</span>
      )}
      <p className="text-xs text-ink-400">{PROPERTY_CONDITION_SCOPE_NOTE}</p>
    </div>
  );
}
