import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DEFAULT_SEARCH_URL_STATE } from "@/components/investor-search/search-url-state";
import type { InvestorSearchResponse } from "@/types/investor-search";

// See investor-search-client.test.tsx for why this is mocked (no real App
// Router context in these unit tests).
vi.mock("next/navigation", () => ({ usePathname: () => "/investor-search" }));

/**
 * Isolated in its own file because it mocks the search Server Action to
 * control timing/outcome — every other investor-search UI test exercises
 * the real engine directly (see investor-search-client.test.tsx).
 */

const emptyResponse: InvestorSearchResponse = {
  criteria: { rawQuery: "", unrecognizedTerms: [] },
  sort: "best_match",
  results: [],
  followUps: [],
  notices: [],
  emphasizedCategories: ["balanced_deal_quality"],
  emphasisSignals: [
    { category: null, source: "overall", weight: 0.4 },
    { category: "balanced_deal_quality", source: "written_or_filter", weight: 0.6 },
  ],
};

let pendingResolve: ((response: InvestorSearchResponse) => void) | undefined;
let pendingReject: ((error: Error) => void) | undefined;

vi.mock("@/lib/investor-search/search-action", () => ({
  runInvestorSearch: vi.fn(
    () =>
      new Promise<InvestorSearchResponse>((resolve, reject) => {
        pendingResolve = resolve;
        pendingReject = reject;
      }),
  ),
}));

beforeEach(() => {
  pendingResolve = undefined;
  pendingReject = undefined;
});

describe("InvestorSearchClient — loading state", () => {
  it("shows a loading indicator while a search is in flight, then clears it once results arrive", async () => {
    const { InvestorSearchClient } = await import("@/components/investor-search/investor-search-client");
    render(
      <InvestorSearchClient initialResponse={emptyResponse} photosById={{}} initialUrlState={DEFAULT_SEARCH_URL_STATE} />,
    );

    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("Searching…")).toBeInTheDocument();

    pendingResolve?.({ ...emptyResponse, results: [] });

    await waitFor(() => expect(screen.queryByText("Searching…")).not.toBeInTheDocument());
  });
});

describe("InvestorSearchClient — error state", () => {
  it("shows an error message rather than crashing when the search fails, and never falls back to a fabricated result", async () => {
    const { InvestorSearchClient } = await import("@/components/investor-search/investor-search-client");
    render(
      <InvestorSearchClient initialResponse={emptyResponse} photosById={{}} initialUrlState={DEFAULT_SEARCH_URL_STATE} />,
    );

    fireEvent.change(screen.getByLabelText("Describe what you're looking for"), { target: { value: "Detroit" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await screen.findByText("Searching…");
    pendingReject?.(new Error("boom"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    // Never falls back to a fabricated non-zero result set on failure.
    expect(screen.getByText("0 properties found")).toBeInTheDocument();
  });
});
