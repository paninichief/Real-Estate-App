import type { InvestorSearchCriteria, SearchFollowUp } from "@/types/investor-search";

/**
 * Deterministic broad-search follow-up suggestions (WEBSITE_SPEC.md section
 * 10.4). Structured application logic, not AI — the same criteria always
 * produce the same (or no) suggestions. This function is purely ADVISORY:
 * it never blocks or gates a search. `searchInvestorProperties` (assemble.ts)
 * always runs and returns results regardless of whether the caller shows or
 * skips these suggestions — the future UI's "Skip and Search Now" control
 * has nothing to defeat here, because nothing here defers the search itself.
 */

const FOLLOW_UP_PRICE: SearchFollowUp = { id: "price", question: "What's your target price range?", topic: "price" };
const FOLLOW_UP_LOCATION: SearchFollowUp = {
  id: "location",
  question: "Any specific city or neighborhood in mind?",
  topic: "location",
};
const FOLLOW_UP_GOAL: SearchFollowUp = {
  id: "goal",
  question: "What's your main investment goal — cash flow, appreciation, risk, or something else?",
  topic: "goal",
};

/** Every criteria field that counts as "the user specified something." Deliberately excludes `rawQuery` and `unrecognizedTerms`, which don't represent supported intent. */
const MEANINGFUL_CRITERIA_KEYS: Array<keyof InvestorSearchCriteria> = [
  "location",
  "minPrice",
  "maxPrice",
  "bedrooms",
  "bathrooms",
  "propertyType",
  "unitCount",
  "multifamilyOnly",
  "occupancy",
  "positiveCashFlow",
  "minMonthlyCashFlow",
  "minCapRatePercent",
  "minCashOnCashReturnPercent",
  "lowerRisk",
  "appreciationFocus",
  "fixAndFlipFocus",
  "beginnerFriendly",
  "multifamily",
  "longTermRental",
  "section8",
  "minOccupancyPercent",
  "minInvestorScore",
  "strategy",
];

/** A search with this many or fewer recognized criteria is "very broad" and may receive follow-ups. */
const BROAD_SEARCH_MAX_CRITERIA = 1;

/**
 * Returns at most 2 deterministic follow-up suggestions for a very broad
 * search — never more, per WEBSITE_SPEC.md section 10.4. A search that
 * already specifies enough (more than `BROAD_SEARCH_MAX_CRITERIA` criteria)
 * gets none at all.
 */
export function generateFollowUps(criteria: InvestorSearchCriteria): SearchFollowUp[] {
  const setCount = MEANINGFUL_CRITERIA_KEYS.filter((key) => criteria[key] !== undefined).length;
  if (setCount > BROAD_SEARCH_MAX_CRITERIA) return [];

  const suggestions: SearchFollowUp[] = [];

  if (criteria.minPrice === undefined && criteria.maxPrice === undefined) {
    suggestions.push(FOLLOW_UP_PRICE);
  }
  if (criteria.location === undefined) {
    suggestions.push(FOLLOW_UP_LOCATION);
  }
  const hasGoal = !!(
    criteria.strategy ||
    criteria.lowerRisk ||
    criteria.appreciationFocus ||
    criteria.fixAndFlipFocus ||
    criteria.beginnerFriendly ||
    criteria.positiveCashFlow ||
    criteria.longTermRental
  );
  if (!hasGoal) {
    suggestions.push(FOLLOW_UP_GOAL);
  }

  return suggestions.slice(0, 2);
}
