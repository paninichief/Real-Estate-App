import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";
import { getMockPropertyDataProvider } from "@/lib/property-data";
import { getMockInvestmentProfile } from "@/lib/investment-profile/fixtures";
import { getMockComparableSales } from "@/lib/comparable-sales/fixtures";
import { evaluateComparableSales } from "@/lib/comparable-sales/engine";
import { calculateInvestorFinancials } from "@/lib/investor-analysis/calculate-investor-financials";
import { getScoringRubricSource, scoreProperty } from "@/lib/scoring";
import type { InvestorSearchCriteria, InvestorSearchResponse, InvestorSearchResult, InvestorSearchSort, InvestorSearchStrategy, SearchNotice } from "@/types/investor-search";
import { parseInvestorSearchQuery } from "./parser";
import { applyStrategy, applyCriteriaOverrides, STRATEGY_DEFINITIONS } from "./strategies";
import { evaluateCriteriaForProperty } from "./filter";
import { deriveEmphasizedCategories, deriveWrittenOrFilterCategories, buildEmphasisSignals, computeTieredMatchScore, buildMatchReasons } from "./match-score";
import { sortResults } from "./sort";
import { generateFollowUps } from "./follow-ups";

/**
 * Investor Search assembly (IMPLEMENTATION_PLAN.md Milestone 4 Part 2 Batch
 * 1). Ties the deterministic parser/strategy/filter/match/sort/follow-up
 * modules together with every approved Part 1 engine — never invents a
 * financial value, comp, or score of its own. No AI, no live API, no
 * Supabase, no network I/O anywhere in this call graph.
 *
 * Property enumeration: `PropertyDataProvider` (property-data/provider.ts)
 * has no "list all properties" method yet — only `searchByAddress` and
 * `getById` — because nothing before this batch needed one. Rather than
 * extend that Part 1 interface (out of scope for this batch, and Part 1 is
 * approved/checkpointed), this module reads the already-exported
 * `PROPERTY_FIXTURES` array directly for the id list, then resolves each
 * property through the real `MockFixtureAdapter` (`getMockPropertyDataProvider()`)
 * so every fact still goes through the same conflict-resolution/provenance
 * logic as any other property lookup. This is a read-only, additive use of
 * Part 1 code — nothing in property-data is modified.
 */

export interface InvestorSearchOptions {
  /** Free-text natural-language query. Defaults to an empty search. */
  query?: string;
  strategy?: InvestorSearchStrategy;
  /** Defaults to "best_match". */
  sort?: InvestorSearchSort;
  /** Reference date passed through to the comps/scoring engines for deterministic tests — defaults to "now" in production, exactly like those engines' own default. */
  asOfDate?: Date;
  /**
   * Milestone 4 Part 2 Batch 2: explicit filter-control values (a "Min
   * Price" field, a "Property Type" select, etc.). Applied last, after the
   * written query is parsed and the strategy has filled its gaps — a
   * defined value here OVERRIDES the same field's parsed/strategy value,
   * since it represents the most deliberate, most recent user action. See
   * `applyCriteriaOverrides` (strategies.ts) for the exact merge rules.
   */
  criteriaOverrides?: Partial<InvestorSearchCriteria>;
}

export async function searchInvestorProperties(options: InvestorSearchOptions = {}): Promise<InvestorSearchResponse> {
  const parsed = parseInvestorSearchQuery(options.query ?? "");
  const withStrategy = applyStrategy(parsed, options.strategy);
  const criteria = applyCriteriaOverrides(withStrategy, options.criteriaOverrides);
  const sort = options.sort ?? "best_match";
  // Preserved exactly as before (Batch 5A-2) — the flat, source-agnostic
  // transparency field; no longer what actually drives matchScore below.
  const emphasizedCategories = deriveEmphasizedCategories(criteria);

  // Batch 5A-2 (Finding 2): written-query/explicit-filter emphasis is read
  // from criteria BEFORE the strategy's own gap-filled defaults are merged
  // in (`writtenOrFilterCriteria`, distinct from the fully-merged `criteria`
  // above) — this is what lets the two tiers be told apart at all. The
  // strategy's own single emphasized category comes directly from its
  // already-correct, single-source definition, never re-derived lossily
  // through the flattened merged criteria the way `emphasizedCategories`
  // still is. Built once per search — every property's match score reuses
  // this same signal list.
  const writtenOrFilterCriteria = applyCriteriaOverrides(parsed, options.criteriaOverrides);
  const writtenOrFilterCategories = deriveWrittenOrFilterCategories(writtenOrFilterCriteria);
  const strategyCategory = options.strategy ? STRATEGY_DEFINITIONS[options.strategy].emphasizedCategory : null;
  const emphasisSignals = buildEmphasisSignals({ writtenOrFilterCategories, strategyCategory });

  const provider = getMockPropertyDataProvider();
  const rubricSource = getScoringRubricSource();
  const engineOptions = options.asOfDate ? { asOfDate: options.asOfDate } : {};

  const results: InvestorSearchResult[] = [];

  for (const fixture of PROPERTY_FIXTURES) {
    const property = await provider.getById(fixture.id);
    if (!property) continue; // defensive — every fixture id is expected to resolve (tested in Batch 2)

    const profile = getMockInvestmentProfile(property.id);
    if (!profile) continue; // defensive — 1:1 fixture/profile coverage is tested in Batch 2

    const financials = calculateInvestorFinancials(property, profile);
    const comps = evaluateComparableSales(property, getMockComparableSales(property.id), engineOptions);
    const scoreReport = await scoreProperty(property, profile, financials, comps, { rubricSource, ...engineOptions });

    const evaluation = evaluateCriteriaForProperty(property, profile, financials, comps, scoreReport, criteria);
    if (!evaluation.passesHardFilters) continue;

    const matchScoreResult = computeTieredMatchScore(scoreReport, emphasisSignals);
    const matchReasons = buildMatchReasons(scoreReport, criteria, emphasizedCategories, evaluation.applied);

    // Batch 1A section E: globally unsupported/deferred criteria (Section 8
    // verification, occupancy percentage) are IDENTICAL for every property —
    // they're disclosed exactly once, at the response level, below. A
    // per-result `notices` entry only ever describes something genuinely
    // specific to THIS property (a metric it individually lacks). The full
    // structured `unsupportedCriteria` array is still attached to every
    // result (see below) so a future UI can explain per-property why a
    // global criterion wasn't applied, without repeating the same notice.
    const notices: SearchNotice[] = evaluation.unavailable.map((u): SearchNotice => ({
      code: `unavailable_${u.key}`,
      message: u.detail ?? "This criterion could not be evaluated for this property.",
      severity: "info",
    }));

    results.push({
      property,
      profile,
      financials,
      comps,
      scoreReport,
      matchScore: matchScoreResult.matchScore,
      matchScoreStatus: matchScoreResult.matchScoreStatus,
      matchScoreConfidence: matchScoreResult.matchScoreConfidence,
      matchScoreEvidenceCoverage: matchScoreResult.matchScoreEvidenceCoverage,
      matchReasons,
      appliedCriteria: evaluation.applied,
      unavailableCriteria: evaluation.unavailable,
      unsupportedCriteria: evaluation.unsupported,
      notices,
      rubricVersion: scoreReport.overall.rubricVersion,
    });
  }

  const { sorted, notice: sortNotice } = sortResults(results, sort);

  const searchNotices: SearchNotice[] = [];
  if (sortNotice) searchNotices.push(sortNotice);

  // SECTION 8 RESTRICTION: preserve intent, never fabricate a status, always disclose the deferral.
  // Batch 2A section E: shortened copy — same code, same severity, same
  // once-per-response placement, same underlying deferred behavior.
  if (criteria.section8) {
    searchNotices.push({
      code: "section8_verification_deferred",
      message:
        "Section 8 verification is not available yet. Your other supported criteria are still applied, but no property is labeled Section 8 approved, eligible, occupied, or recommended.",
      severity: "warning",
    });
  }
  if (criteria.minOccupancyPercent !== undefined) {
    searchNotices.push({
      code: "occupancy_percent_unsupported",
      message: `DealFactor cannot verify a numeric occupancy rate (you requested at least ${criteria.minOccupancyPercent}%) for any property in Milestone 4 — only a confirmed occupied/vacant status when available.`,
      severity: "warning",
    });
  }

  // Batch 5A-1b (Finding 5): a financial hard filter is only ever evaluated
  // against a "calculated" metric, whose own provenance pill (see
  // metric-display.tsx) already discloses per-property estimate quality —
  // this is the one, response-level, once-only notice that the filter
  // itself relied on those same estimate-based figures, never repeated per
  // card.
  if (
    criteria.minMonthlyCashFlow !== undefined ||
    criteria.minCapRatePercent !== undefined ||
    criteria.minCashOnCashReturnPercent !== undefined
  ) {
    searchNotices.push({
      code: "financial_filter_uses_estimates",
      message: "Financial filters use estimate-based metrics from mock and default inputs.",
      severity: "info",
    });
  }

  const followUps = generateFollowUps(criteria);

  return { criteria, sort, results: sorted, followUps, notices: searchNotices, emphasizedCategories, emphasisSignals };
}
