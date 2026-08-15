"use client";

import type { ReactNode } from "react";

export interface SectionShellProps {
  id: string;
  title: string;
  isExpanded: boolean;
  onToggle: () => void;
  /** Captures this section's heading element so the owning shell (`InvestorAnalysisShell`) can move focus to it after a navigation selection. */
  headingRef?: (node: HTMLHeadingElement | null) => void;
  children: ReactNode;
}

/**
 * The accordion primitive shared by all 13 Full Investor Analysis sections
 * (Milestone 4 Part 3, CP3). Follows the WAI-ARIA APG disclosure pattern —
 * the heading wraps the toggle button (`<h2><button aria-expanded
 * aria-controls>`) rather than sitting beside it, so a single semantic
 * element carries both "this is a heading" and "this is the interactive
 * control for it."
 *
 * The content region below is always rendered (never conditionally
 * unmounted) and toggles the native `hidden` attribute — not a CSS-only
 * visibility trick — so collapsed content is genuinely inert: removed from
 * the accessibility tree and the tab order by the browser itself, never
 * reachable by keyboard or focusable, while still existing as a real DOM
 * node that `aria-controls` can legitimately point to even while collapsed.
 * `role="region"` is deliberately omitted here (CP7 correction: not a literal
 * WAI-ARIA APG mandate, as an earlier version of this comment overstated —
 * the general, widely-recognized best practice of skipping the region role
 * on a large number of repetitive panels, like this page's 13, to avoid
 * landmark-navigation clutter); `aria-labelledby` alone still associates the
 * content with its heading, and heading-based navigation remains the primary,
 * fully-functional way to reach each section.
 *
 * `headingRef` lets the owning shell capture this section's `<h2>` so it can
 * move focus to it after a nav/selector click — the heading carries
 * `tabIndex={-1}` so it is programmatically focusable without ever entering
 * the normal Tab order (only the toggle button itself is naturally
 * tab-reachable).
 */
export function SectionShell({ id, title, isExpanded, onToggle, headingRef, children }: SectionShellProps) {
  const headingId = `${id}-heading`;
  const contentId = `${id}-content`;

  return (
    <section aria-labelledby={headingId} className="border-b border-border-subtle py-2">
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-4 rounded-sm focus:outline-none focus:ring-2 focus:ring-gold-500"
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-controls={contentId}
          className="flex w-full items-center justify-between gap-2 px-2 py-3 text-left text-base font-semibold text-navy-900 dark:text-white"
        >
          <span>{title}</span>
          <span aria-hidden="true" className="text-ink-400">
            {isExpanded ? "−" : "+"}
          </span>
        </button>
      </h2>
      <div id={contentId} aria-labelledby={headingId} hidden={!isExpanded} className="px-2 pb-4 pt-1">
        {children}
      </div>
    </section>
  );
}
