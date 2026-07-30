import type { SearchFollowUp, SearchNotice } from "@/types/investor-search";

/**
 * The established gold-bordered notice-banner treatment, reused verbatim
 * (see `manual-deal-results.tsx` / `property/[propertyId]/page.tsx`) for
 * genuine warnings/deferrals — response-level notices (Section 8 deferred,
 * occupancy-percent unsupported, sort data unavailable, etc.) appear here
 * exactly once, never repeated per property card (Batch 1A section E; Batch
 * 2 section I).
 *
 * Broad-search follow-up suggestions (Batch 2A section D) are deliberately
 * styled differently — a slim, borderless, neutral-toned accent line rather
 * than a boxed banner — so they read as a quiet tip, not a warning or an
 * error, and never suggest the broad search itself was invalid. The same
 * structured `SearchFollowUp[]` questions are preserved, just laid out
 * compactly (inline, not a bulleted block) to avoid competing for attention
 * with the mock-data disclosure above it.
 */
export function SearchNotices({ notices, followUps }: { notices: SearchNotice[]; followUps: SearchFollowUp[] }) {
  if (notices.length === 0 && followUps.length === 0) return null;

  return (
    <div aria-label="Search notices" className="flex flex-col gap-2">
      {notices.map((notice) => (
        <div
          key={notice.code}
          role="status"
          className="rounded-md border border-gold-500 bg-surface-muted px-4 py-3 text-sm text-navy-900 dark:text-white"
        >
          {notice.message}
        </div>
      ))}
      {followUps.length > 0 && (
        <p className="border-l-2 border-border-subtle py-1 pl-3 text-xs text-ink-600 dark:text-ink-400">
          <span className="font-medium text-navy-900 dark:text-white">Tip: </span>
          {followUps.map((followUp) => followUp.question).join(" ")}
        </p>
      )}
    </div>
  );
}
