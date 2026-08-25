"use client";

import { useEffect, useId, useRef } from "react";
import type { InvestorSearchResult } from "@/types/investor-search";
import type { PropertyType } from "@/types/property";
import { formatCurrency, formatPercent } from "@/lib/deal-analyzer/format";
import { PROPERTY_TYPE_LABELS } from "@/lib/property-data/labels";
import { FinancialMetricValue, AssumptionValue, ScoreValue, MatchScoreValue } from "./metric-display";
import { StatusPill } from "./status-pill";
import { OCCUPANCY_STATUS_LABELS, SCORING_CATEGORY_LABELS, QUICK_VIEW_SCORING_CATEGORIES, COMPS_STATUS_LABELS } from "./labels";

const NOT_AVAILABLE = "Not available";

const DISPLAY_UNIT_COUNT: Partial<Record<PropertyType, number>> = {
  single_family: 1,
  condo: 1,
  townhouse: 1,
  duplex: 2,
  triplex: 3,
  fourplex: 4,
};

const FOCUSABLE_SELECTOR = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Property Quick View (Milestone 4 Part 2 Batch 3, section A). Every field
 * rendered here comes directly from the already-assembled `result` object —
 * no financial, comparable-sales, scoring, or match formula is recomputed or
 * duplicated. `section_8_suitability` is deliberately never rendered (see
 * `labels.ts`), and nothing here ever claims a property is Section 8
 * approved/eligible/occupied/recommended.
 *
 * Dialog semantics (section B): a manually managed `role="dialog"` panel
 * (not the native `<dialog>` element, to keep behavior fully predictable and
 * testable in this project's test environment) with its own focus trap,
 * Escape-to-close, focus-on-open, and a full-screen backdrop that blocks
 * background clicks and disables background scroll while open. Focus
 * restoration to the triggering "Quick view" button is handled by the
 * caller (`investor-search-client.tsx`), which knows which button opened it.
 */
export function QuickViewPanel({ result, onClose }: { result: InvestorSearchResult; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const headingId = useId();

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    (focusable[0] ?? panel).focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel) return;

      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const { property, profile, financials, comps, scoreReport, matchScore, matchScoreStatus, matchScoreConfidence, matchReasons, notices, rubricVersion } =
    result;
  const address = property.address.value;
  const unitCount = DISPLAY_UNIT_COUNT[property.propertyType.value ?? "unknown"];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-navy-950/50" aria-hidden="true" onClick={onClose} />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        className="relative flex h-full w-full flex-col gap-6 overflow-y-auto bg-surface p-6 shadow-xl focus:outline-none sm:w-[28rem]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={headingId} className="font-display text-xl font-semibold text-navy-900 dark:text-white">
              {address?.line1 ?? "Address not available"}
            </h2>
            <p className="text-sm text-ink-600 dark:text-ink-400">
              {address ? `${address.city}, ${address.state} ${address.zip}` : NOT_AVAILABLE}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick view"
            className="rounded-full border border-border-subtle p-1.5 text-ink-400 hover:text-navy-900 dark:hover:text-white"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <p className="text-2xl font-semibold tabular-nums text-navy-900 dark:text-white">
          {property.price.value != null ? formatCurrency(property.price.value) : NOT_AVAILABLE}
        </p>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div className="min-w-0">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Type</dt>
            <dd className="mt-0.5 break-words text-navy-900 dark:text-white">
              {property.propertyType.value ? PROPERTY_TYPE_LABELS[property.propertyType.value] : NOT_AVAILABLE}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Bedrooms</dt>
            <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{property.bedrooms.value ?? NOT_AVAILABLE}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Bathrooms</dt>
            <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{property.bathrooms.value ?? NOT_AVAILABLE}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Square footage</dt>
            <dd className="mt-0.5 break-words text-navy-900 dark:text-white">
              {property.squareFootage.value != null ? `${property.squareFootage.value.toLocaleString()} sqft` : NOT_AVAILABLE}
            </dd>
          </div>
          {unitCount !== undefined && (
            <div className="min-w-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Units</dt>
              <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{unitCount}</dd>
            </div>
          )}
          {property.occupancyStatus?.value != null && (
            <div className="min-w-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Occupancy</dt>
              <dd className="mt-0.5 break-words text-navy-900 dark:text-white">{OCCUPANCY_STATUS_LABELS[property.occupancyStatus.value]}</dd>
            </div>
          )}
        </dl>

        <section aria-label="Scores" className="border-t border-border-subtle pt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-400">{scoreReport.recommendation}</p>
          <dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Overall investor score</dt>
              <dd className="mt-0.5">
                <ScoreValue score={scoreReport.overall.score} status={scoreReport.overall.status} likelyRange={scoreReport.overall.likelyRange} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-400">Match score</dt>
              <dd className="mt-0.5">
                <MatchScoreValue matchScore={matchScore} matchScoreStatus={matchScoreStatus} matchScoreConfidence={matchScoreConfidence} />
              </dd>
            </div>
          </dl>
          {matchReasons.length > 0 && (
            <ul className="mt-2 flex flex-col gap-0.5 text-sm text-ink-600 dark:text-ink-400">
              {matchReasons.map((reason) => (
                <li key={reason.text}>• {reason.text}</li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Category scores" className="border-t border-border-subtle pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Category scores</h3>
          <dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {QUICK_VIEW_SCORING_CATEGORIES.map((category) => {
              const categoryResult = scoreReport.categories.find((c) => c.category === category);
              return (
                <div key={category}>
                  <dt className="text-xs text-ink-400">{SCORING_CATEGORY_LABELS[category]}</dt>
                  <dd className="mt-0.5">
                    {categoryResult ? (
                      <ScoreValue score={categoryResult.score} status={categoryResult.status} likelyRange={categoryResult.likelyRange} />
                    ) : (
                      NOT_AVAILABLE
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <section aria-label="Quick numbers" className="border-t border-border-subtle pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Quick numbers</h3>
          {/* Batch 5A-1b (Finding 5): one shared disclosure sentence for the whole panel — never repeated per metric; each metric's own provenance pill (via FinancialMetricValue) carries the specific detail. */}
          <p className="mt-1 text-xs text-ink-400">Financial metrics may use mock estimates and default assumptions.</p>
          <dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ink-400">Expected monthly rent</dt>
              <dd className="mt-0.5">
                <AssumptionValue value={profile.expectedMonthlyRent} format={formatCurrency} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Monthly cash flow</dt>
              <dd className="mt-0.5">
                <FinancialMetricValue result={financials.monthlyCashFlow} format={formatCurrency} />
                {financials.monthlyCashFlow.status === "unavailable" && (
                  <p className="mt-0.5 text-xs text-ink-400">{financials.monthlyCashFlow.reason}</p>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Cap rate</dt>
              <dd className="mt-0.5">
                <FinancialMetricValue result={financials.capRate} format={formatPercent} />
                {financials.capRate.status === "unavailable" && <p className="mt-0.5 text-xs text-ink-400">{financials.capRate.reason}</p>}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Cash-on-cash return</dt>
              <dd className="mt-0.5">
                <FinancialMetricValue result={financials.cashOnCashReturn} format={formatPercent} />
                {financials.cashOnCashReturn.status === "unavailable" && (
                  <p className="mt-0.5 text-xs text-ink-400">{financials.cashOnCashReturn.reason}</p>
                )}
              </dd>
            </div>
          </dl>
        </section>

        <section aria-label="Comparable sales" className="border-t border-border-subtle pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Comparable-sales estimate</h3>
          <dl className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ink-400">Estimated fair value</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-navy-900 dark:text-white">
                {comps.estimatedFairValue != null ? formatCurrency(comps.estimatedFairValue) : NOT_AVAILABLE}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Likely range</dt>
              <dd className="mt-0.5 text-navy-900 dark:text-white">
                {comps.likelyValueRange ? `${formatCurrency(comps.likelyValueRange.low)} – ${formatCurrency(comps.likelyValueRange.high)}` : NOT_AVAILABLE}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-400">Confidence</dt>
              <dd className="mt-0.5 inline-flex flex-wrap items-center gap-2">
                <StatusPill tone={comps.status === "confident" ? "neutral" : "warning"}>{COMPS_STATUS_LABELS[comps.status]}</StatusPill>
                {comps.confidence != null && <span className="text-xs text-ink-400">{Math.round(comps.confidence * 100)}%</span>}
              </dd>
            </div>
          </dl>
        </section>

        {notices.length > 0 && (
          <section aria-label="Missing-data notices" className="border-t border-border-subtle pt-4">
            <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Missing-data explanations</h3>
            <ul className="mt-2 flex flex-col gap-1 text-xs text-ink-600 dark:text-ink-400">
              {notices.map((notice) => (
                <li key={notice.code}>{notice.message}</li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-auto flex flex-col gap-3 border-t border-border-subtle pt-4">
          <p className="text-xs text-ink-400">Scoring rubric version: {rubricVersion}</p>
          {/*
           * Milestone 4 Part 3, CP6: two distinct CTAs, styled with clearly different emphasis so they can never be
           * mistaken for each other — "View Full Investor Analysis" (primary, solid) goes to the new dedicated
           * investor-analysis route (Part 3); "View full property details" (secondary, outline) is the existing,
           * unmodified general-property link (label and href both untouched).
           *
           * CP-corrective (cross-route Back/state-restoration fix): plain native `<a>` elements, not `next/link`,
           * deliberately — Investor Search synchronizes its own URL (q=/qv=/filters/sort/view) via raw
           * `window.history.pushState`/`replaceState` (investor-search-client.tsx, untouched by this fix). A
           * client-side `<Link>` transition away from this page copies Next's own internal router-tree/canonical-URL
           * bookkeeping forward from the very first real navigation to this page, never refreshing it for any of
           * those raw-pushed URLs — so a later cross-route browser Back restores that stale bookkeeping instead of
           * the actual Investor Search state the user left. A normal document navigation here sidesteps Next's
           * client router entirely for this one hop (in both directions), so the browser's own native history
           * restores the exact URL/state on Back. This intentionally trades the SPA transition for reliable
           * Back/Forward on this specific search-to-property hop — no new navigation state, URL-state, calculation,
           * or persistence is introduced.
           */}
          <a
            href={`/property/${property.id}/investor`}
            className="inline-block rounded-md bg-navy-900 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-navy-800 dark:bg-gold-500 dark:text-navy-950 dark:hover:bg-gold-400"
          >
            View Full Investor Analysis
          </a>
          <a
            href={`/property/${property.id}`}
            className="inline-block rounded-md border border-border-subtle px-4 py-2 text-center text-sm font-semibold text-navy-900 hover:bg-surface-muted dark:text-white"
          >
            View full property details
          </a>
        </div>
      </div>
    </div>
  );
}
