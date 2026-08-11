import { notFound } from "next/navigation";
import { assembleInvestorAnalysis } from "@/lib/property-investor-analysis/assemble-investor-analysis";
import { LISTING_STATUS_LABELS } from "@/lib/property-data/labels";
import type { CategoryScoreResult, ScoringCategory } from "@/types/scoring";
import { InvestorAnalysisShell, type AnalysisSectionDefinition } from "@/components/property-investor-analysis/investor-analysis-shell";
import { OffMarketBanner } from "@/components/property-investor-analysis/off-market-banner";
import { TopSummary } from "@/components/property-investor-analysis/top-summary";
import { CategoryScoreGrid } from "@/components/property-investor-analysis/category-score-grid";
import { AnalysisUnavailableNotice } from "@/components/property-investor-analysis/analysis-unavailable-notice";
import { FinancialPerformanceSection } from "@/components/property-investor-analysis/sections/financial-performance-section";
import { PricingComparablesSection } from "@/components/property-investor-analysis/sections/pricing-comparables-section";
import { RiskAnalysisSection } from "@/components/property-investor-analysis/sections/risk-analysis-section";
import { NeighborhoodMarketSection } from "@/components/property-investor-analysis/sections/neighborhood-market-section";
import { RentalLeasingOutlookSection } from "@/components/property-investor-analysis/sections/rental-leasing-outlook-section";
import { AppreciationResaleSection } from "@/components/property-investor-analysis/sections/appreciation-resale-section";
import { PropertyConditionSection } from "@/components/property-investor-analysis/sections/property-condition-section";
import { RenovationAnalysisSection } from "@/components/property-investor-analysis/sections/renovation-analysis-section";
import { FutureStrategiesSection } from "@/components/property-investor-analysis/sections/future-strategies-section";
import { Section8Section } from "@/components/property-investor-analysis/sections/section-8-section";
import { EnvironmentalRiskSection } from "@/components/property-investor-analysis/sections/environmental-risk-section";
import { DataSourcesSection } from "@/components/property-investor-analysis/sections/data-sources-section";
import { AssumptionsSection } from "@/components/property-investor-analysis/sections/assumptions-section";
import type { InvestorAnalysisAssembly } from "@/types/property-investor-analysis";

/** `PropertyScoreReport.categories` always carries all 7 `ScoringCategory` entries (guaranteed by `scoreProperty()`) — this fallback exists only as a defensive last resort, mirroring the identical, already-approved pattern in `top-summary.tsx`. Never recomputes a score. */
function findCategory(categories: CategoryScoreResult[], category: ScoringCategory): CategoryScoreResult {
  return (
    categories.find((c) => c.category === category) ?? {
      category,
      status: "insufficient_data",
      score: null,
      likelyRange: null,
      confidence: null,
      evidenceCoverage: null,
      reasoning: [],
      rubricVersion: "",
    }
  );
}

/** Builds the 13 approved sections, in the approved order, with stable navigation ids — entirely from the already-assembled `InvestorAnalysisAssembly`. No section here recomputes a financial metric, score, comps valuation, provenance, strength/risk, or assumption; each section component consumes the real engine output verbatim. */
function buildSections(assembly: InvestorAnalysisAssembly, isOffMarket: boolean): AnalysisSectionDefinition[] {
  const { property, profile, financials, comps, scoreReport } = assembly;
  const risk = findCategory(scoreReport.categories, "risk");
  const appreciation = findCategory(scoreReport.categories, "appreciation");
  const flipPotential = findCategory(scoreReport.categories, "flip_potential");
  const section8 = findCategory(scoreReport.categories, "section_8_suitability");

  return [
    {
      id: "financial-performance",
      label: "Financial Performance",
      content: <FinancialPerformanceSection financials={financials} profile={profile} />,
    },
    {
      id: "pricing-comparables",
      label: "Pricing and Comparable Sales",
      content: <PricingComparablesSection price={property.price.value} isOffMarket={isOffMarket} comps={comps} />,
    },
    {
      id: "risk-analysis",
      label: "Risk Analysis",
      content: (
        <RiskAnalysisSection
          riskCategory={risk}
          condition={property.condition}
          vacancyRatePercent={profile.vacancyRatePercent}
          compsConfidence={comps.confidence}
        />
      ),
    },
    {
      id: "neighborhood-market",
      label: "Neighborhood and Market",
      content: <NeighborhoodMarketSection />,
    },
    {
      id: "rental-leasing-outlook",
      label: "Rental and Leasing Outlook",
      content: (
        <RentalLeasingOutlookSection expectedMonthlyRent={profile.expectedMonthlyRent} vacancyRatePercent={profile.vacancyRatePercent} />
      ),
    },
    {
      id: "appreciation-resale",
      label: "Appreciation and Resale",
      content: <AppreciationResaleSection appreciationCategory={appreciation} />,
    },
    {
      id: "property-condition",
      label: "Property Condition",
      content: <PropertyConditionSection condition={property.condition} />,
    },
    {
      id: "renovation-analysis",
      label: "Renovation Analysis",
      content: <RenovationAnalysisSection flipPotentialCategory={flipPotential} />,
    },
    {
      id: "future-strategies",
      label: "Future Strategies",
      content: <FutureStrategiesSection />,
    },
    {
      id: "section-8",
      label: "Section 8",
      content: <Section8Section section8Suitability={section8} />,
    },
    {
      id: "environmental-risk",
      label: "Environmental Risk",
      content: <EnvironmentalRiskSection />,
    },
    {
      id: "data-sources",
      label: "Data Sources",
      content: (
        <DataSourcesSection property={property} profile={profile} rubricVersion={scoreReport.overall.rubricVersion} comps={comps} />
      ),
    },
    {
      id: "assumptions",
      label: "Assumptions",
      content: <AssumptionsSection profile={profile} />,
    },
  ];
}

/**
 * Full Investor Analysis page (Milestone 4 Part 3, CP5; WEBSITE_SPEC.md
 * section 8.6) — `src/app/property/[propertyId]/investor/page.tsx`. Sibling
 * route to the existing general property page
 * (`src/app/property/[propertyId]/page.tsx`), which this route never reads
 * from or modifies. Branches on `assembleInvestorAnalysis()`'s three-state
 * result exactly as approved:
 *
 * - `property_not_found` → `notFound()`, identical to the general page's own
 *   handling of an unknown id.
 * - `analysis_unavailable` → the property is real and confirmed to exist;
 *   only its investment profile is missing. Renders the real address/listing
 *   status plus `AnalysisUnavailableNotice` — never the full 13-section
 *   shell, never a fabricated profile/financials/comps/score.
 * - `ready` → the complete page: address `<h1>`, listing-status context, the
 *   off-market banner (only when `isOffMarket`), `TopSummary`,
 *   `CategoryScoreGrid`, and all 13 sections via `InvestorAnalysisShell`.
 *
 * `isOffMarket` is computed exactly once here, from
 * `property.listingStatus.value === "off_market"` (the same check the
 * general property page already uses), and passed down as a plain prop to
 * every component that needs it (`TopSummary`, `PricingComparablesSection`,
 * the off-market banner) — no child re-derives listing status independently,
 * so none of them can ever disagree with each other.
 */
export default async function InvestorAnalysisPage({
  params,
}: {
  params: Promise<{ propertyId: string }>;
}) {
  const { propertyId } = await params;
  const result = await assembleInvestorAnalysis(propertyId);

  if (result.status === "property_not_found") {
    notFound();
  }

  if (result.status === "analysis_unavailable") {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <AnalysisUnavailableNotice property={result.property} />
      </div>
    );
  }

  const { assembly } = result;
  const { property, scoreReport } = assembly;
  const isOffMarket = property.listingStatus.value === "off_market";
  const address = property.address.value?.formatted ?? "Address not available";
  const listingStatusLabel = property.listingStatus.value !== null ? LISTING_STATUS_LABELS[property.listingStatus.value] : "Not available";

  const sections = buildSections(assembly, isOffMarket);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <InvestorAnalysisShell
        headerContent={
          <div>
            <h1 className="font-display text-3xl font-semibold text-navy-900 dark:text-white">{address}</h1>
            <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">
              {listingStatusLabel} · Last updated {new Date(property.lastUpdatedAt).toLocaleString()}
            </p>
          </div>
        }
        offMarketBanner={isOffMarket ? <OffMarketBanner /> : undefined}
        topSummary={
          <>
            <TopSummary assembly={assembly} isOffMarket={isOffMarket} />
            {/* h3, matching TopSummary's own "Main strengths"/"Main risks" sub-heading level — the 13 approved
                sections (rendered below via InvestorAnalysisShell) are the only content that owns an h2 on this
                page, so section-heading queries/counts are never polluted by this supplementary grid. */}
            <section aria-label="Category scores">
              <h3 className="text-xs font-medium uppercase tracking-wide text-ink-400">Category scores</h3>
              <div className="mt-2">
                <CategoryScoreGrid categories={scoreReport.categories} />
              </div>
            </section>
          </>
        }
        sections={sections}
      />
    </div>
  );
}
