import type { InvestorSearchCriteria } from "@/types/investor-search";
import type { PropertyType } from "@/types/property";

/**
 * Deterministic, non-AI natural-language search parser
 * (IMPLEMENTATION_PLAN.md Milestone 4 Part 2 Batch 1 / WEBSITE_SPEC.md
 * section 10.4). Pure regex/keyword matching only — no network call, no
 * model call, same input always produces the same output. Never throws:
 * malformed or garbage input degrades to an (almost) empty criteria object
 * with the raw text preserved, not an error.
 *
 * Design principle: an EXACT number (a `$` amount or a `%` figure) becomes a
 * hard filter field (e.g. `minMonthlyCashFlow`). A comparative/vague word
 * ("strong," "good," "high") near the same concept, with NO exact number
 * captured, sets `positiveCashFlow` instead — a ranking PREFERENCE, never a
 * fabricated threshold. This is why `positiveCashFlow` is deliberately
 * broader than its name: it also flags vague cap-rate/cash-on-cash
 * emphasis, since Part 1's scoring rubric has no separate category for
 * those two metrics — cash_flow is the closest existing category, and using
 * it for ranking emphasis (never as an invented numeric filter) is an
 * honest, documented mapping.
 *
 * CASH-FLOW / PRICE DISAMBIGUATION (Milestone 4 Part 2 Batch 1A, section A):
 * a single `$` amount must never become BOTH a cash-flow threshold and a
 * price threshold. Generic directional words ("at least," "over," "under,"
 * "more than," …) are ambiguous on their own — they can just as easily mean
 * "at least $X in cash flow" as "at least $X price." Rather than picking
 * whichever keyword is textually nearest (which fails on sentences like "At
 * least $700 monthly cash flow under $175,000," where "cash flow" is
 * numerically closer to the SECOND dollar amount than the first), a `$`
 * amount is only ever treated as a cash-flow figure when it matches one of a
 * small, curated set of tight, unbroken phrasings that connect a dollar
 * amount directly to the words "cash flow" (see `CASH_FLOW_DOLLAR_FORWARD_RE`
 * / `CASH_FLOW_DOLLAR_REVERSE_RE`) — never a generic wide window. Once a `$`
 * amount is claimed this way, its literal `$` is masked out of the text
 * before price parsing runs, so it can never also satisfy `MAX_PRICE_RE` /
 * `MIN_PRICE_RE`. A `$` amount with neither a tight cash-flow phrasing nor a
 * price trigger/noun nearby is left unclaimed (no field is set) and its raw
 * text is preserved in `unrecognizedTerms` for disclosure — never guessed.
 */

const NUM = "[\\d,]+(?:\\.\\d+)?";

const WORD_NUMBERS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
};

/** Converts spelled-out numbers ("four-unit") to digits ("4-unit") before running numeric patterns — never changes the stored `rawQuery`. */
function normalizeNumberWords(text: string): string {
  return text.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, (m) => WORD_NUMBERS[m.toLowerCase()] ?? m);
}

function parseNumber(raw: string): number {
  return Number(raw.replace(/,/g, ""));
}

/** Replaces the single `$` character at `index` with a non-`$` placeholder, so a later regex requiring a literal `$` can never re-match the same dollar figure — used to keep a cash-flow-claimed amount from also being read as a price threshold (and vice versa). */
function maskCharAt(text: string, index: number): string {
  return `${text.slice(0, index)}#${text.slice(index + 1)}`;
}

interface DollarClaim {
  value: number;
  /** Index of the literal `$` character within the searched text — used to mask it out for downstream parsing. */
  matchIndex: number;
}

function toDollarValue(numGroup: string, suffixGroup: string | undefined): number {
  const value = parseNumber(numGroup);
  return suffixGroup ? value * 1000 : value;
}

/** Finds a `X%`/`X percent` figure near a keyword phrase, in either order. Requires an explicit `%`/`percent` — never matches a bare number. */
function findPercentNear(text: string, keywordAlternation: string): number | undefined {
  const after = new RegExp(`(?:${keywordAlternation})[^%\\d]{0,25}?(${NUM})\\s*(?:%|percent)`, "i");
  const before = new RegExp(`(${NUM})\\s*(?:%|percent)[^%\\d]{0,25}?(?:${keywordAlternation})`, "i");
  const m = text.match(after) ?? text.match(before);
  return m ? parseNumber(m[1]) : undefined;
}

/** True when a keyword phrase is present without a captured exact number nearby — the "vague mention" case. */
function hasVagueMentionOnly(text: string, keywordAlternation: string, exactValue: number | undefined): boolean {
  if (exactValue !== undefined) return false;
  return new RegExp(keywordAlternation, "i").test(text);
}

const CASH_FLOW_WORDS = "cash\\s*flow";
const CAP_RATE_WORDS = "cap\\s*rate";
const COC_WORDS = "cash[- ]?on[- ]?cash(?:\\s+return)?|coc(?:\\s+return)?";
const OCCUPANCY_PERCENT_WORDS = "occupan(?:cy|t)";

/**
 * A small, curated set of connector words allowed to sit between a `$`
 * amount and the words "cash flow" for it to count as a tight, unbroken
 * cash-flow phrasing (see the file-level doc comment). Deliberately does NOT
 * include price-only words like "under"/"below"/"over" — if one of those
 * sits in the gap instead, the phrasing is a separate price clause, not a
 * cash-flow one (e.g. "cash flow under $175,000" must NOT match).
 */
const CASH_FLOW_CONNECTORS = "(?:of|in|monthly|at\\s+least)";
/** "$700 monthly cash flow" — a dollar amount directly followed (via only allowed connectors) by "cash flow". */
const CASH_FLOW_DOLLAR_FORWARD_RE = new RegExp(
  `\\$\\s*(${NUM})\\s*(k\\b|thousand\\b)?(?:\\s+${CASH_FLOW_CONNECTORS})*\\s+cash\\s*flow`,
  "i",
);
/** "cash flow of at least $500" — "cash flow" directly followed (via only allowed connectors) by a dollar amount. */
const CASH_FLOW_DOLLAR_REVERSE_RE = new RegExp(
  `cash\\s*flow(?:\\s+${CASH_FLOW_CONNECTORS})*\\s+\\$\\s*(${NUM})\\s*(k\\b|thousand\\b)?`,
  "i",
);

const MAX_PRICE_RE =
  /\b(?:under|below|less\s+than|up\s+to|no\s+more\s+than|max(?:imum)?(?:\s+price)?(?:\s+of)?)\s+\$\s*([\d,]+(?:\.\d+)?)\s*(k\b|thousand\b)?/i;
const MIN_PRICE_RE =
  /\b(?:over|above|at\s+least|more\s+than|min(?:imum)?(?:\s+price)?(?:\s+of)?)\s+\$\s*([\d,]+(?:\.\d+)?)\s*(k\b|thousand\b)?/i;
/** Fallback for a bare property-price noun with no min/max directional word (e.g. "purchase price of $250,000," "budget of $150,000") — only consulted when neither MAX_PRICE_RE nor MIN_PRICE_RE already matched. Defaults to `maxPrice` (a stated price/budget reads as a ceiling figure), never a fabricated min/max guess beyond that documented default. */
const PRICE_NOUN_RE = /\b(?:purchase\s+price|budget|price)\b\s*(?:of|is|:)?\s*\$\s*([\d,]+(?:\.\d+)?)\s*(k\b|thousand\b)?/i;
const BEDROOMS_RE = /\b(\d+)\s*[- ]?\s*(?:bed(?:room)?s?|br)\b/i;
const BATHROOMS_RE = /\b(\d+(?:\.\d+)?)\s*[- ]?\s*(?:bath(?:room)?s?|ba)\b/i;
const UNIT_COUNT_RE = /\b([1-4])\s*[- ]?\s*units?\b/i;
const OCCUPANCY_PERCENT_RE = new RegExp(`(${NUM})\\s*(?:%|percent)[^%\\d]{0,25}?(?:${OCCUPANCY_PERCENT_WORDS})`, "i");

const PROPERTY_TYPE_PATTERNS: Array<[RegExp, PropertyType, number | undefined]> = [
  [/\bsingle[- ]family\b/i, "single_family", undefined],
  [/\bcondo(?:minium)?\b/i, "condo", undefined],
  [/\btownhouse\b/i, "townhouse", undefined],
  [/\bduplex\b/i, "duplex", 2],
  [/\btriplex\b/i, "triplex", 3],
  [/\bfourplex\b/i, "fourplex", 4],
];

/** Every word used by a recognized pattern's own vocabulary, plus common connective/stopwords — anything else left over becomes an "unrecognized term." */
const KNOWN_WORDS = new Set(
  [
    "bed",
    "beds",
    "bedroom",
    "bedrooms",
    "br",
    "bath",
    "baths",
    "bathroom",
    "bathrooms",
    "ba",
    "unit",
    "units",
    "detroit",
    "under",
    "below",
    "less",
    "than",
    "up",
    "to",
    "no",
    "more",
    "max",
    "maximum",
    "min",
    "minimum",
    "price",
    "of",
    "over",
    "above",
    "at",
    "least",
    "single",
    "family",
    "condo",
    "condominium",
    "townhouse",
    "duplex",
    "triplex",
    "fourplex",
    "tenant",
    "occupied",
    "vacant",
    "occupancy",
    "occupant",
    "cash",
    "flow",
    "positive",
    "cap",
    "rate",
    "on",
    "coc",
    "return",
    "returns",
    "lower",
    "low",
    "risk",
    "safer",
    "appreciation",
    "appreciating",
    "fix",
    "and",
    "flip",
    "flipping",
    "beginner",
    "friendly",
    "first",
    "time",
    "investor",
    "new",
    "multi",
    "multifamily",
    "multi-family",
    "long",
    "term",
    "rental",
    "rentals",
    "buy",
    "hold",
    "section",
    "8",
    "housing",
    "choice",
    "voucher",
    "percent",
    "thousand",
    "k",
    "find",
    "properties",
    "property",
    "homes",
    "home",
    "with",
    "in",
    "a",
    "an",
    "the",
    "for",
    "that",
    "deal",
    "deals",
    "strong",
    "good",
    "high",
    "best",
    "great",
    "is",
    "are",
    "me",
    "please",
    "show",
    "looking",
    "want",
    "need",
    "properties.",
  ].map((w) => w.toLowerCase()),
);

function extractUnrecognizedTerms(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[$%]/g, " ")
    .split(/[^a-z0-9'-]+/i)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w));

  const seen = new Set<string>();
  const unrecognized: string[] = [];
  for (const word of words) {
    if (KNOWN_WORDS.has(word) || seen.has(word)) continue;
    seen.add(word);
    unrecognized.push(word);
    if (unrecognized.length >= 10) break; // defensive cap against pathological input
  }
  return unrecognized;
}

/**
 * Parses a natural-language investor search query into structured
 * `InvestorSearchCriteria`. Deterministic and side-effect free. Always
 * returns a valid object — never throws, even for `null`/`undefined`/empty/
 * garbage input.
 */
export function parseInvestorSearchQuery(query: string | null | undefined): InvestorSearchCriteria {
  const rawQuery = typeof query === "string" ? query : "";

  try {
    return parseInternal(rawQuery);
  } catch {
    // Defense in depth: a parsing failure must never surface as an
    // uncaught error to the caller — degrade to an honest empty parse.
    return { rawQuery, unrecognizedTerms: [] };
  }
}

function parseInternal(rawQuery: string): InvestorSearchCriteria {
  const text = normalizeNumberWords(rawQuery);
  const criteria: InvestorSearchCriteria = { rawQuery, unrecognizedTerms: [] };

  if (!text.trim()) {
    return criteria;
  }

  if (/\bdetroit\b/i.test(text)) {
    criteria.location = { detroit: true, city: "Detroit", state: "MI" };
  }

  // --- Cash-flow / price dollar-amount disambiguation (section A) --------
  // A `$` amount is claimed by cash flow ONLY via a tight, unbroken phrasing
  // (see CASH_FLOW_DOLLAR_FORWARD_RE / _REVERSE_RE's own doc comments) —
  // never a generic proximity window. Once claimed, its `$` is masked out of
  // a working copy of the text so price parsing (which runs next, against
  // that masked copy) can never also treat the same figure as a price.
  let maskedText = text;
  let cashFlowClaim: DollarClaim | undefined;

  const cashFlowForwardMatch = text.match(CASH_FLOW_DOLLAR_FORWARD_RE);
  if (cashFlowForwardMatch && cashFlowForwardMatch.index !== undefined) {
    cashFlowClaim = {
      value: toDollarValue(cashFlowForwardMatch[1], cashFlowForwardMatch[2]),
      matchIndex: cashFlowForwardMatch.index, // pattern starts with \$, so this IS the "$" position
    };
  } else {
    const cashFlowReverseMatch = text.match(CASH_FLOW_DOLLAR_REVERSE_RE);
    if (cashFlowReverseMatch && cashFlowReverseMatch.index !== undefined) {
      cashFlowClaim = {
        value: toDollarValue(cashFlowReverseMatch[1], cashFlowReverseMatch[2]),
        matchIndex: cashFlowReverseMatch.index + cashFlowReverseMatch[0].indexOf("$"),
      };
    }
  }
  if (cashFlowClaim) {
    criteria.minMonthlyCashFlow = cashFlowClaim.value;
    maskedText = maskCharAt(maskedText, cashFlowClaim.matchIndex);
  }

  const maxPriceMatch = maskedText.match(MAX_PRICE_RE);
  if (maxPriceMatch && maxPriceMatch.index !== undefined) {
    criteria.maxPrice = toDollarValue(maxPriceMatch[1], maxPriceMatch[2]);
    maskedText = maskCharAt(maskedText, maxPriceMatch.index + maxPriceMatch[0].indexOf("$"));
  }
  const minPriceMatch = maskedText.match(MIN_PRICE_RE);
  if (minPriceMatch && minPriceMatch.index !== undefined) {
    criteria.minPrice = toDollarValue(minPriceMatch[1], minPriceMatch[2]);
    maskedText = maskCharAt(maskedText, minPriceMatch.index + minPriceMatch[0].indexOf("$"));
  }
  // Bare property-price noun ("purchase price of $X," "budget of $X") — only
  // consulted when no directional trigger already resolved a price, so it
  // never overrides a min/max that's already been established.
  if (criteria.maxPrice === undefined && criteria.minPrice === undefined) {
    const priceNounMatch = maskedText.match(PRICE_NOUN_RE);
    if (priceNounMatch && priceNounMatch.index !== undefined) {
      criteria.maxPrice = toDollarValue(priceNounMatch[1], priceNounMatch[2]);
      maskedText = maskCharAt(maskedText, priceNounMatch.index + priceNounMatch[0].indexOf("$"));
    }
  }

  // Any `$` amount still present in maskedText was never claimed by cash
  // flow or price — preserved for disclosure, never guessed into a field.
  const unclaimedDollarTexts: string[] = [];
  const leftoverDollarRe = /\$\s*[\d,]+(?:\.\d+)?\s*(?:k\b|thousand\b)?/gi;
  let leftoverMatch: RegExpExecArray | null;
  while ((leftoverMatch = leftoverDollarRe.exec(maskedText)) !== null) {
    unclaimedDollarTexts.push(leftoverMatch[0].trim());
  }

  const bedroomsMatch = text.match(BEDROOMS_RE);
  if (bedroomsMatch) criteria.bedrooms = parseNumber(bedroomsMatch[1]);

  const bathroomsMatch = text.match(BATHROOMS_RE);
  if (bathroomsMatch) criteria.bathrooms = parseNumber(bathroomsMatch[1]);

  const unitCountMatch = text.match(UNIT_COUNT_RE);
  if (unitCountMatch) criteria.unitCount = parseNumber(unitCountMatch[1]);

  for (const [pattern, propertyType, impliedUnitCount] of PROPERTY_TYPE_PATTERNS) {
    if (pattern.test(text)) {
      criteria.propertyType = propertyType;
      if (criteria.unitCount === undefined && impliedUnitCount !== undefined) {
        criteria.unitCount = impliedUnitCount;
      }
      break;
    }
  }

  const isOccupied = /\btenant[- ]occupied\b/i.test(text) || /\boccupied\b/i.test(text);
  const isVacant = /\bvacant\b/i.test(text);
  if (isOccupied && !isVacant) {
    criteria.occupancy = "occupied";
  } else if (isVacant && !isOccupied) {
    criteria.occupancy = "vacant";
  }
  // If both are present, that's a genuine conflict — leave `occupancy`
  // unset rather than guessing which the user meant; the conflicting words
  // still surface (they're KNOWN_WORDS, so not flagged as unrecognized, but
  // neither filter is silently applied either).

  const occupancyPercentMatch = text.match(OCCUPANCY_PERCENT_RE);
  if (occupancyPercentMatch) {
    // Preserved for disclosure only — see the type's own doc comment: no
    // property has a numeric occupancy rate, so this can never be applied.
    criteria.minOccupancyPercent = parseNumber(occupancyPercentMatch[1]);
  }

  const minMonthlyCashFlow = cashFlowClaim?.value;

  const minCapRate = findPercentNear(text, CAP_RATE_WORDS);
  if (minCapRate !== undefined) criteria.minCapRatePercent = minCapRate;

  const minCoc = findPercentNear(text, COC_WORDS);
  if (minCoc !== undefined) criteria.minCashOnCashReturnPercent = minCoc;

  // Vague/comparative mentions (no exact number captured) become a ranking
  // PREFERENCE — never an invented threshold.
  const vagueCashFlow =
    /\bpositive\s+(?:monthly\s+)?cash\s*flow\b/i.test(text) ||
    hasVagueMentionOnly(text, CASH_FLOW_WORDS, minMonthlyCashFlow) ||
    hasVagueMentionOnly(text, CAP_RATE_WORDS, minCapRate) ||
    hasVagueMentionOnly(text, COC_WORDS, minCoc);
  if (vagueCashFlow) criteria.positiveCashFlow = true;

  if (/\blower[- ]risk\b/i.test(text) || /\blow[- ]risk\b/i.test(text) || /\bsafer\b/i.test(text)) {
    criteria.lowerRisk = true;
  }
  if (/\bappreciat(?:ion|ing)\b/i.test(text)) {
    criteria.appreciationFocus = true;
  }
  if (/\bfix[- ]and[- ]flip\b/i.test(text) || /\bflip(?:ping)?\b/i.test(text)) {
    criteria.fixAndFlipFocus = true;
  }
  if (/\bbeginner[- ]friendly\b/i.test(text) || /\bfirst[- ]time\s+investor\b/i.test(text) || /\bnew\s+investor\b/i.test(text)) {
    criteria.beginnerFriendly = true;
  }
  if (/\bmulti[- ]?family\b/i.test(text)) {
    criteria.multifamily = true;
  }
  if (/\blong[- ]term\s+rental\b/i.test(text) || /\bbuy\s+and\s+hold\b/i.test(text)) {
    criteria.longTermRental = true;
  }
  if (/\bsection[- ]?8\b/i.test(text) || /\bhousing\s+choice\s+voucher\b/i.test(text)) {
    criteria.section8 = true;
  }

  // Word-based unrecognized terms, plus any `$` amount that couldn't be
  // safely classified as either a cash-flow or a price figure — preserved
  // for disclosure, never silently dropped and never guessed into a field.
  criteria.unrecognizedTerms = [...extractUnrecognizedTerms(text), ...unclaimedDollarTexts].slice(0, 10);

  return criteria;
}
