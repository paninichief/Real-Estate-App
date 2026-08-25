"use server";

import { searchInvestorProperties, type InvestorSearchOptions } from "./assemble";
import type { InvestorSearchResponse } from "@/types/investor-search";

/**
 * Thin Server Action wrapper around `searchInvestorProperties` (Milestone 4
 * Part 2 Batch 2). Required, not optional: `assemble.ts` imports
 * `@/lib/property-data`, whose `getPropertyDataProvider()` statically
 * imports the `server-only`-guarded RentCast adapter — bundling that graph
 * directly into a "use client" component fails the build. Routing every
 * client-triggered re-search through this Server Action keeps the entire
 * search engine (and the inert RentCast code path it sits next to) out of
 * the browser bundle entirely, exactly like the existing
 * `searchPropertyByAddress` Server Action in
 * `src/lib/property-data/search-actions.ts` already does for address search.
 * No new logic lives here — it only forwards to the approved, tested engine.
 */
export async function runInvestorSearch(options: InvestorSearchOptions): Promise<InvestorSearchResponse> {
  return searchInvestorProperties(options);
}
