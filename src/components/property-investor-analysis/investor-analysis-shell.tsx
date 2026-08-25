"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SideNav, type AnalysisSectionNavItem } from "./side-nav";
import { SectionSelector } from "./section-selector";
import { SectionShell } from "./section-shell";

export interface AnalysisSectionDefinition {
  id: string;
  label: string;
  content: ReactNode;
  /** Whether this section starts expanded. Defaults to collapsed. */
  initialExpanded?: boolean;
}

export interface InvestorAnalysisShellProps {
  /** Property identity/header content (address, off-market status, etc.) — plain `ReactNode`, never computed here. */
  headerContent?: ReactNode;
  /** The already-assembled top summary — computed and rendered entirely outside the shell. */
  topSummary: ReactNode;
  offMarketBanner?: ReactNode;
  sections: AnalysisSectionDefinition[];
}

/**
 * The interactive shell for the Full Investor Analysis page (Milestone 4
 * Part 3, CP3): desktop side navigation + mobile section selector + 13
 * expandable sections, all driven from ONE shared `expandedSections`/
 * `activeSectionId` state pair. Owns ONLY presentation and interaction
 * state — it never imports or computes financial, scoring, comparable-sales,
 * or property data; every piece of content it renders (`headerContent`,
 * `topSummary`, `offMarketBanner`, each section's `content`) arrives as an
 * already-rendered `ReactNode` prop.
 *
 * Multiple sections may be expanded simultaneously (not an exclusive
 * accordion) — matching `DataSourcesPanel`'s existing independent-toggle
 * convention extended to 13 sections.
 *
 * Active-section tracking is click-driven only: `handleSelectSection` is the
 * ONE shared handler both `SideNav` and `SectionSelector` call — neither
 * implements its own navigation logic. There is no `IntersectionObserver`,
 * scroll listener, or resize-driven tracking anywhere in this component.
 */
export function InvestorAnalysisShell({ headerContent, topSummary, offMarketBanner, sections }: InvestorAnalysisShellProps) {
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    () => new Set(sections.filter((section) => section.initialExpanded).map((section) => section.id)),
  );
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  // The section a nav/selector click most recently asked to be scrolled to and focused — cleared once that has
  // actually happened. A ref, not state, would race the effect below (a ref update doesn't trigger a re-run); this
  // MUST be state so the effect re-fires every time a new selection is requested, including re-selecting the
  // already-active section.
  const [pendingFocusSectionId, setPendingFocusSectionId] = useState<string | null>(null);
  const headingRefs = useRef<Map<string, HTMLHeadingElement>>(new Map());

  const navItems: AnalysisSectionNavItem[] = sections.map((section) => ({ id: section.id, label: section.label }));

  const handleToggle = useCallback((id: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  /**
   * The one shared section-selection handler. Steps 1-2 (mark active, expand
   * if collapsed) run synchronously here; steps 3-5 (wait for the commit,
   * scroll, focus) run in the effect below once React has actually
   * committed the expanded heading — never a fixed `setTimeout`.
   */
  const handleSelectSection = useCallback((id: string) => {
    setActiveSectionId(id); // 1. mark the selected section active
    setExpandedSections((prev) => (prev.has(id) ? prev : new Set(prev).add(id))); // 2. expand it when collapsed
    setPendingFocusSectionId(id); // request steps 3-5 below
  }, []);

  useEffect(() => {
    if (pendingFocusSectionId === null) return;
    // CP7 defensive fix: if the pending request refers to a section that isn't in `sections` at all, it can never
    // resolve (no heading for it will ever mount) — clear it immediately rather than leaving it dangling, which
    // would otherwise re-run this effect forever on every future `expandedSections` change and hit the same early
    // return below. `sections` is effectively static per page load today, so this branch is not reachable via any
    // current code path — purely defensive, in case a future checkpoint ever makes it dynamic. Deferred via
    // `queueMicrotask`, not called synchronously as the effect's only action — this project's lint config
    // (react-hooks/set-state-in-effect) flags a setState call that isn't preceded by a real side effect in the
    // same branch; investor-search-client.tsx's own analogous deferred-clear effect uses the identical pattern.
    if (!sections.some((section) => section.id === pendingFocusSectionId)) {
      queueMicrotask(() => setPendingFocusSectionId(null));
      return;
    }
    // 3. Wait until React has committed the expansion AND the target heading is mounted — gates on both the real
    // state (not an assumption about batching) and the ref itself, so this is correct even if a future section's
    // content becomes conditionally rendered. Re-runs automatically (this effect is keyed on both dependencies)
    // once either condition becomes true, with no fixed timer anywhere.
    if (!expandedSections.has(pendingFocusSectionId)) return;
    const heading = headingRefs.current.get(pendingFocusSectionId);
    if (!heading) return; // not yet mounted — do not focus a collapsed/hidden/absent heading
    // jsdom doesn't implement `scrollIntoView` at all (a known limitation elsewhere in this codebase too, e.g.
    // investor-search-client.tsx's Split-view scroll effect) — the optional call keeps tests from crashing on it
    // while still calling the real method in a browser.
    heading.scrollIntoView?.({ block: "start" }); // 4. scroll the heading into view
    heading.focus(); // 5. move keyboard focus to that heading
    setPendingFocusSectionId(null); // clear the pending request now that it has succeeded
  }, [pendingFocusSectionId, expandedSections, sections]);

  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
      <div className="flex flex-col gap-8 lg:order-2 lg:min-w-0 lg:flex-1">
        {headerContent}
        {offMarketBanner}
        {topSummary}

        <div className="lg:hidden">
          <SectionSelector sections={navItems} activeSectionId={activeSectionId} onSelect={handleSelectSection} />
        </div>

        <div className="flex flex-col">
          {sections.map((section) => (
            <SectionShell
              key={section.id}
              id={section.id}
              title={section.label}
              isExpanded={expandedSections.has(section.id)}
              onToggle={() => handleToggle(section.id)}
              headingRef={(node) => {
                if (node) {
                  headingRefs.current.set(section.id, node);
                } else {
                  headingRefs.current.delete(section.id);
                }
              }}
            >
              {section.content}
            </SectionShell>
          ))}
        </div>
      </div>

      <div className="hidden lg:order-1 lg:block lg:w-56 lg:shrink-0">
        <SideNav sections={navItems} activeSectionId={activeSectionId} onSelect={handleSelectSection} />
      </div>
    </div>
  );
}
