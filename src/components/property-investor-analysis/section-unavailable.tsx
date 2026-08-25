/**
 * Honest "not modeled yet" body content for the three Full Investor Analysis
 * sections with zero underlying data anywhere in Milestone 4 (Neighborhood
 * and Market, Future Strategies, Environmental Risk — Milestone 4 Part 3,
 * CP3). Deliberately does not accept a title — the owning `SectionShell`
 * already renders the section's `<h2>` heading; this is only the body.
 */
export function SectionUnavailable({ reason }: { reason: string }) {
  return <p className="text-sm text-ink-600 dark:text-ink-400">{reason}</p>;
}
