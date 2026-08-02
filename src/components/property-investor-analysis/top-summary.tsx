import type { InvestorAnalysisAssembly } from "@/types/property-investor-analysis";
import type { CategoryScoreResult, ScoringCategory } from "@/types/scoring";
import { formatCurrency, formatPercent } from "@/lib/deal-analyzer/format";
import { FinancialMetricValue, AssumptionValue, ScoreValue } from "@/components/investor-search/metric-display";
import { StatusPill } from "@/components/investor-search/status-pill";
import { financialInputSourceStatusLabel } from "./labels";
import { deriveTopSummaryHighlights, deriveMissingOrLowConfidenceNotes } from "./top-summary-highlights";

/**
 * Full Investor Analysis top summary (Milestone 4 Part 3, CP2;
 * WEBSITE_SPEC.md section 8.6). Every value comes directly from the
 * already-assembled `InvestorAnalysisAssembly` (`assembleInvestorAnalysis`,
 * CP1) — no financial, comparable-sales, or scoring formula is recomputed or
 * duplicated here. A field with no supporting data in Milestone 4 renders an
 * honest "Not available"/"Not applicable" state, never a fabricated or
 * zeroed value.
 */

const NOT_AVAILABLE = "Not available";

export const TOTAL_CASH_REQUIRED_EXPLANATION = "Closing costs, reserves, and renovation costs are not currently modeled.";
export const DOWN_PAYMENT_CAVEAT = "Down payment only — excludes closing costs, reserves, and renovation costs.";
export const OFF_MARKET_RECOMMENDATION_QUALIFICATION =
  "This property is off-market. The score describes the available mock data and is not an active recommendation to purchase the property.";
export const LEASING_OUTLOOK_UNAVAILABLE = "Not available — rental demand and time-to-lease data aren't modeled yet.";
export const RESALE_OUTLOOK_CAVEAT =
  "Based on the same appreciation signal above — a dedicated resale-cost and timeline model isn't built yet.";
export const NO_MISSING_INFO_MESSAGE = "No missing or low-confidence items for this property.";

/** `PropertyScoreReport.categories` always carries all 7 `ScoringCategory` entries (guaranteed by `scoreProperty()`) — this fallback exists only as a defensive last resort, never expected to actually trigger. */
function findCategory(categories: CategoryScoreResult[], category: ScoringCategory): CategoryScoreResult {
  return (
    categories.find((c) => c.category === category) ?? {
      category,
      status: "insufficient_data",
      score: null,
      likelyRange: null,
      confidence: null,
      evidenceCoverage: null,
      reasoning: [],
      rubricVersion: "",
    }
  );
}

/** Display-only subtraction of two already-computed numbers — no valuation logic. */
function priceDifferenceWording(fairValue: number | null, referencePrice: number | null, referenceLabel: string): string {
  if (fairValue === null || referencePrice === null) return NOT_AVAILABLE;
  const diff = fairValue - referencePrice;
  if (diff > 0) return `${formatCurrency(diff)} above ${referenceLabel}`;
  if (diff < 0) return `${formatCurrency(Math.abs(diff))} below ${referenceLabel}`;
  return `Matches ${referenceLabel}`;
}

export interface TopSummaryProps {
  assembly: InvestorAnalysisAssembly;
  /** Computed once by the caller (`page.tsx`, from `property.listingStatus`) and passed down explicitly — never independently re-derived here, so this summary's price wording and the page's off-market banner can never disagree with each other. */
  isOffMarket: boolean;
}

export function TopSummary({ assembly, isOffMarket }: TopSummaryProps) {
  const { property, profile, financialInputs, financials, comps, scoreReport } = assembly;

  const risk = findCategory(scoreReport.categories, "risk");
  const appreciation = findCategory(scoreReport.categories, "appreciation");
  const section8 = findCategory(scoreReport.categories, "section_8_suitability");

  const priceLabel = isOffMarket ? "Price on record" : "Asking price";
  const priceReferenceLabel = isOffMarket ? "price on record" : "asking price";
  const price = property.price.value;

  const highlights = deriveTopSummaryHighlights(scoreReport);
  const missingNotes = deriveMissingOrLowConfidenceNotes({ scoreReport, financials, comps });

  return (
    <section aria-label="Top summary" className="flex flex-col gap-6">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Overall investor score</dt>
          <dd className="mt-0.5">
            <ScoreValue score={scoreReport.overall.score} status={scoreReport.overall.status} likelyRange={scoreReport.overall.likelyRange} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Likely score range</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {scoreReport.overall.likelyRange
              ? `${scoreReport.overall.likelyRange.low}–${scoreReport.overall.likelyRange.high}`
              : NOT_AVAILABLE}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Recommendation</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {scoreReport.recommendation}
            {isOffMarket && <p className="mt-1 text-xs text-ink-600 dark:text-ink-400">{OFF_MARKET_RECOMMENDATION_QUALIFICATION}</p>}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">{priceLabel}</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">{price !== null ? formatCurrency(price) : NOT_AVAILABLE}</dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Estimated fair value</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {comps.estimatedFairValue !== null ? formatCurrency(comps.estimatedFairValue) : NOT_AVAILABLE}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Estimated fair value versus {priceReferenceLabel}</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {priceDifferenceWording(comps.estimatedFairValue, price, priceReferenceLabel)}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Monthly cash flow</dt>
          <dd className="mt-0.5">
            <FinancialMetricValue result={financials.monthlyCashFlow} format={formatCurrency} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Annual cash flow</dt>
          <dd className="mt-0.5">
            <FinancialMetricValue result={financials.annualCashFlow} format={formatCurrency} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Cap rate</dt>
          <dd className="mt-0.5">
            <FinancialMetricValue result={financials.capRate} format={formatPercent} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Cash-on-cash return</dt>
          <dd className="mt-0.5">
            <FinancialMetricValue result={financials.cashOnCashReturn} format={formatPercent} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Total cash required</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">
            {NOT_AVAILABLE}
            <p className="mt-1 text-xs text-ink-600 dark:text-ink-400">{TOTAL_CASH_REQUIRED_EXPLANATION}</p>
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Down payment</dt>
          <dd className="mt-0.5">
            <span className="inline-flex flex-wrap items-center gap-2">
              {financialInputs.inputs.downPayment !== null ? (
                <span className="font-semibold tabular-nums text-navy-900 dark:text-white">
                  {formatCurrency(financialInputs.inputs.downPayment)}
                </span>
              ) : (
                <span className="text-sm text-ink-600 dark:text-ink-400">{NOT_AVAILABLE}</span>
              )}
              <StatusPill>{financialInputSourceStatusLabel(financialInputs.provenance.downPayment)}</StatusPill>
            </span>
            <p className="mt-1 text-xs text-ink-600 dark:text-ink-400">{DOWN_PAYMENT_CAVEAT}</p>
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Expected rent</dt>
          <dd className="mt-0.5">
            <AssumptionValue value={profile.expectedMonthlyRent} format={formatCurrency} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Risk level</dt>
          <dd className="mt-0.5">
            <ScoreValue score={risk.score} status={risk.status} likelyRange={risk.likelyRange} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Appreciation potential</dt>
          <dd className="mt-0.5">
            <ScoreValue score={appreciation.score} status={appreciation.status} likelyRange={appreciation.likelyRange} />
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Leasing outlook</dt>
          <dd className="mt-0.5 text-sm text-ink-600 dark:text-ink-400">{LEASING_OUTLOOK_UNAVAILABLE}</dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Resale outlook</dt>
          <dd className="mt-0.5">
            <ScoreValue score={appreciation.score} status={appreciation.status} likelyRange={appreciation.likelyRange} />
            <p className="mt-1 text-xs text-ink-600 dark:text-ink-400">{RESALE_OUTLOOK_CAVEAT}</p>
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Section 8 status</dt>
          <dd className="mt-0.5 text-navy-900 dark:text-white">Not applicable</dd>
        </div>

        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Section 8 suitability</dt>
          <dd className="mt-0.5">
            <ScoreValue score={section8.score} status={section8.status} likelyRange={section8.likelyRange} />
          </dd>
        </div>
      </dl>

      <div>
        <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Main strengths</h3>
        {highlights.strengths.length > 0 ? (
          <ul className="mt-1 list-disc pl-5 text-sm text-navy-900 dark:text-white">
            {highlights.strengths.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">{NOT_AVAILABLE}</p>
        )}
      </div>

      <div>
        <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Main risks</h3>
        {highlights.risks.length > 0 ? (
          <ul className="mt-1 list-disc pl-5 text-sm text-navy-900 dark:text-white">
            {highlights.risks.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">{NOT_AVAILABLE}</p>
        )}
      </div>

      <div>
        <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Missing or low-confidence information</h3>
        {missingNotes.length > 0 ? (
          <ul className="mt-1 list-disc pl-5 text-sm text-ink-600 dark:text-ink-400">
            {missingNotes.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">{NO_MISSING_INFO_MESSAGE}</p>
        )}
      </div>
    </section>
  );
}
