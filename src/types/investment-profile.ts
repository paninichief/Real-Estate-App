/**
 * Investor-analysis assumptions and estimates (Milestone 4 Part 1). These are
 * intentionally a separate type family from `NormalizedProperty` /
 * `PropertyFact` in property.ts: expected rent, vacancy, taxes, insurance,
 * maintenance, management fee, HOA, utilities, and financing assumptions are
 * never property facts, so they must never be displayable with the
 * "Confirmed" fact styling. Keeping the status vocabulary and wrapper type
 * distinct — not just differently named — is what makes that a type-system
 * guarantee instead of a naming convention (Milestone 4 Planning Review
 * Revision 2, section 4).
 */
export type InvestorInputStatus =
  | "estimated" // would be a real market-derived estimate in production
  | "mock_estimate" // explicitly synthetic dev/test value — never shown as real
  | "default_assumption" // a standard assumption not yet customized by the user
  | "user_input" // the user edited this value directly
  | "not_available"
  | "insufficient_data";

export interface InvestorAnalysisValue<T> {
  value: T | null;
  status: InvestorInputStatus;
  /** e.g. "Based on mock comparable rent data" — optional human-readable context. */
  note?: string;
}

/**
 * Investor-analysis inputs and assumptions for a single property, keyed by
 * `propertyId`. Deliberately separate from `NormalizedProperty` (property
 * facts only) per IMPLEMENTATION_PLAN.md's Milestone 4 scope: expected rent,
 * vacancy, taxes, insurance, maintenance, management fee, HOA, utilities, and
 * financing assumptions are investor-analysis inputs, not property facts.
 */
export interface PropertyInvestmentProfile {
  propertyId: string;
  expectedMonthlyRent: InvestorAnalysisValue<number>;
  vacancyRatePercent: InvestorAnalysisValue<number>;
  propertyTaxesMonthly: InvestorAnalysisValue<number>;
  insuranceMonthly: InvestorAnalysisValue<number>;
  hoaMonthly: InvestorAnalysisValue<number>;
  maintenanceReserveMonthly: InvestorAnalysisValue<number>;
  managementFeePercent: InvestorAnalysisValue<number>;
  utilitiesMonthly: InvestorAnalysisValue<number>;
  financingAssumptions: {
    downPaymentPercent: InvestorAnalysisValue<number>;
    interestRatePercent: InvestorAnalysisValue<number>;
    loanTermYears: InvestorAnalysisValue<number>;
  };
}
