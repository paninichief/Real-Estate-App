"use client";

import type { AnalysisSectionNavItem } from "./side-nav";

export interface SectionSelectorProps {
  sections: AnalysisSectionNavItem[];
  activeSectionId: string | null;
  /** The exact same shared section-selection handler `SideNav` calls — this component implements no navigation logic of its own. */
  onSelect: (id: string) => void;
}

/**
 * Mobile section selector for the Full Investor Analysis page (Milestone 4
 * Part 3, CP3) — the same section list and ids as `SideNav`, calling the
 * identical `onSelect` handler passed down from `InvestorAnalysisShell`.
 */
export function SectionSelector({ sections, activeSectionId, onSelect }: SectionSelectorProps) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-xs font-medium uppercase tracking-wide text-ink-400">Jump to section</span>
      <select
        value={activeSectionId ?? ""}
        onChange={(event) => onSelect(event.target.value)}
        className="rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-navy-900 dark:text-white"
      >
        {activeSectionId === null && (
          <option value="" disabled>
            Select a section
          </option>
        )}
        {sections.map((section) => (
          <option key={section.id} value={section.id}>
            {section.label}
          </option>
        ))}
      </select>
    </label>
  );
}
