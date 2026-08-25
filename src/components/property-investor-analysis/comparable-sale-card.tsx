import type { ComparableStrength, ScoredComparableSale } from "@/types/comparable-sale";
import { formatCurrency } from "@/lib/deal-analyzer/format";

const STRENGTH_LABELS: Record<ComparableStrength, string> = {
  strong: "Strong match",
  moderate: "Moderate match",
  weak: "Weak match",
};

const NOT_AVAILABLE = "Not available";

/**
 * One comparable sale, as selected and scored by `evaluateComparableSales()`
 * (Milestone 4 Part 3, CP4). Every value here is read directly off the real
 * `ScoredComparableSale` — no similarity score, valuation, or selection
 * reason is recomputed. `similarities`/`differences` are the engine's own
 * computed comparison output (distinct from the fixture-authored
 * `selectionReasons`), and both `factorsConsidered` and `factorsUnavailable`
 * are shown honestly rather than silently dropped — `factorsConsidered`
 * lists which comparison factors actually had usable data on both sides,
 * exactly as the engine produced it, in the same order, never generated or
 * inferred here.
 */
export function ComparableSaleCard({ scoredComp }: { scoredComp: ScoredComparableSale }) {
  const { comp, similarityScore, evidenceCoverage, strength, similarities, differences, factorsConsidered, factorsUnavailable } =
    scoredComp;

  return (
    <li className="rounded-md border border-border-subtle p-4 text-sm">
      <h4 className="font-semibold text-navy-900 dark:text-white">{comp.address.formatted}</h4>

      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <dt className="text-ink-400">Sale price</dt>
          <dd className="text-navy-900 dark:text-white">{formatCurrency(comp.salePrice)}</dd>
        </div>
        <div>
          <dt className="text-ink-400">Sale date</dt>
          <dd className="text-navy-900 dark:text-white">{new Date(comp.saleDate).toLocaleDateString()}</dd>
        </div>
        <div>
          <dt className="text-ink-400">Distance</dt>
          <dd className="text-navy-900 dark:text-white">{comp.distanceMiles.toFixed(1)} mi</dd>
        </div>
        <div>
          <dt className="text-ink-400">Price per square foot</dt>
          <dd className="text-navy-900 dark:text-white">
            {comp.pricePerSquareFoot !== null ? formatCurrency(comp.pricePerSquareFoot) : NOT_AVAILABLE}
          </dd>
        </div>
        <div>
          <dt className="text-ink-400">Similarity</dt>
          <dd className="text-navy-900 dark:text-white">
            {Math.round(similarityScore * 100)}% ({STRENGTH_LABELS[strength]})
          </dd>
        </div>
        <div>
          <dt className="text-ink-400">Evidence coverage</dt>
          <dd className="text-navy-900 dark:text-white">{Math.round(evidenceCoverage * 100)}%</dd>
        </div>
      </dl>

      {comp.selectionReasons.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-400">Why selected</p>
          <ul className="mt-1 list-disc pl-5 text-xs text-ink-600 dark:text-ink-400">
            {comp.selectionReasons.map((reason, index) => (
              <li key={index}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {similarities.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-400">Similarities</p>
          <ul className="mt-1 list-disc pl-5 text-xs text-ink-600 dark:text-ink-400">
            {similarities.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {differences.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-400">Differences</p>
          <ul className="mt-1 list-disc pl-5 text-xs text-ink-600 dark:text-ink-400">
            {differences.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {factorsConsidered.length > 0 && (
        <p className="mt-2 text-xs text-ink-400">Factors compared: {factorsConsidered.join(", ")}.</p>
      )}

      {factorsUnavailable.length > 0 && (
        <p className="mt-2 text-xs text-ink-400">Not compared (data unavailable): {factorsUnavailable.join(", ")}.</p>
      )}
    </li>
  );
}
