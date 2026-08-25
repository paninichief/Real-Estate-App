"use client";

// "Positive cash flow" (space-separated, not hyphenated) so the deterministic
// parser's `\bpositive\s+cash\s*flow\b` wording actually matches when this
// example is clicked and submitted — a hyphenated "positive-cash-flow" would
// silently fail to parse as the intended vague cash-flow preference.
const EXAMPLE_SEARCHES = [
  "Detroit rentals under $150,000",
  "Positive cash flow properties",
  "Tenant-occupied homes",
  "Four-unit properties in Detroit",
];

/**
 * Free-text natural-language search box (Milestone 4 Part 2 Batch 2, section
 * B; example chips added in Batch 2A section C). Submitting runs the existing
 * deterministic parser/search engine only — this component has no AI
 * dependency and makes no network call itself. Clicking an example chip only
 * populates the search field; it never submits on its own, so the user can
 * still edit the text before running the search.
 */
export function SearchInput({
  value,
  onChange,
  onSubmit,
  onClear,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
}) {
  return (
    <form
      role="search"
      aria-label="Investor property search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor="investor-search-query" className="text-sm font-medium text-navy-900 dark:text-white">
        Describe what you&apos;re looking for
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="investor-search-query"
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="e.g. Detroit rentals under $150,000"
          className="w-full flex-1 rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-navy-900 placeholder:text-ink-400 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500 dark:text-white"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            className="rounded-md bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 dark:bg-gold-500 dark:text-navy-950 dark:hover:bg-gold-400"
          >
            Search
          </button>
          {value.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear search"
              className="rounded-md border border-border-subtle px-4 py-2 text-sm font-semibold text-navy-900 hover:bg-surface-muted dark:text-white"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div role="group" aria-label="Example searches" className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-ink-400">Try:</span>
        {EXAMPLE_SEARCHES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => onChange(example)}
            className="rounded-full border border-border-subtle px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-gold-500 dark:text-white"
          >
            {example}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-400">
        DealFactor cannot verify Section 8 status — see the notice below whenever Section 8 wording is used.
      </p>
    </form>
  );
}
