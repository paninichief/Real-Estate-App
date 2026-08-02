"use client";

/** Shared by `SideNav` and `SectionSelector` — both are driven from the exact same list, never two independent copies. */
export interface AnalysisSectionNavItem {
  id: string;
  label: string;
}

export interface SideNavProps {
  sections: AnalysisSectionNavItem[];
  activeSectionId: string | null;
  /** The one shared section-selection handler — `SectionSelector` calls this exact same function, never a separate implementation. */
  onSelect: (id: string) => void;
}

/**
 * Desktop side navigation for the Full Investor Analysis page (Milestone 4
 * Part 3, CP3). Click-driven only — never updates `activeSectionId` itself,
 * only reports the click upward via `onSelect`; the owning shell
 * (`InvestorAnalysisShell`) is the single source of truth for which section
 * is active.
 */
export function SideNav({ sections, activeSectionId, onSelect }: SideNavProps) {
  return (
    <nav aria-label="Analysis sections" className="flex flex-col gap-1">
      {sections.map((section) => {
        const isActive = section.id === activeSectionId;
        return (
          <button
            key={section.id}
            type="button"
            onClick={() => onSelect(section.id)}
            aria-current={isActive ? "true" : undefined}
            className={`rounded-md px-3 py-2 text-left text-sm font-medium ${
              isActive
                ? "bg-navy-900 text-white dark:bg-gold-500 dark:text-navy-950"
                : "text-ink-600 hover:bg-surface-muted dark:text-ink-400"
            }`}
          >
            {section.label}
          </button>
        );
      })}
    </nav>
  );
}
