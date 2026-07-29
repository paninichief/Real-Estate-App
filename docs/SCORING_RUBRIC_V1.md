# DealFactor Investor Scoring Rubric — v1 (`2026.07-v1`)

**Status: initial, simplified v1 rubric.** This is deterministic application
code, not AI-generated, and not a final or validated scoring model. Every
formula, weight, and threshold below is implemented exactly as documented
in `src/lib/scoring/engine.ts` and `src/lib/scoring/rubric.ts`, and is
covered by automated tests in `tests/unit/scoring/`.

Every score this rubric produces records the version string `2026.07-v1`
(`CategoryScoreResult.rubricVersion` / `OverallScoreResult.rubricVersion`).
Bump `SCORING_RUBRIC_VERSION` in `rubric.ts` — and this document — whenever
a formula, weight, or threshold below changes.

**Batch 4A correction (current):** a read-only scoring/financial-integrity
audit of Part 1 identified three issues, corrected below: (1) Flip Potential
could reach full `"scored"` confidence despite having no renovation
economics modeled — it is now capped at `"low_confidence"`; (2) Appreciation
gave property age (an unvalidated proxy) equal weight to the market-grounded
comps-value gap — age's weight is now reduced; (3) Beginner Suitability and
Balanced Deal Quality, both composed from Cash Flow/Risk/Appreciation's own
scores, were also separately weighted into the Overall Investor Score,
double-counting that evidence — they no longer contribute to the overall
figure, though they remain fully calculated and displayed as their own
category scores.

The rubric is exposed through the `ScoringRubricSource` interface
(`src/types/scoring.ts`) so it can be replaced later (e.g. by an
admin-configurable, Supabase-backed source) without changing the scoring
engine itself. Only `CodeDefaultRubricSource` — this document — is active
in Milestone 4.

---

## 1. Inputs the engine uses

The scoring engine (`scoreProperty`) never invents a financial number. It
only reads:

- `NormalizedProperty` facts (property type, condition, year built, price, etc.)
- `PropertyInvestmentProfile` assumptions/estimates (rent, vacancy rate, etc.)
- `InvestorFinancialCalculationResults` — already-calculated FinancialEngine
  outputs (`src/lib/investor-analysis/calculate-investor-financials.ts`)
- `ComparableSalesResult` — the comparable-sales engine's output
  (`src/lib/comparable-sales/engine.ts`)

## 2. Signals, evidence coverage, and confidence — the shared pattern

Every category is built from a fixed list of **signals**. Each signal has a
documented weight, and the weights for one category always sum to exactly
1.0. A signal is either **available** (both sides of the comparison have
usable data) or not — an unavailable signal is never scored as 0 or as a
negative value; it simply doesn't participate.

For a category with available signals `i`:

```
rawScore        = Σ(weight_i × score_i) / Σ(weight_i)     — renormalized over available signals only
evidenceCoverage = Σ(weight_i)                              — fraction (0–1) of the category's total intended weight that was available
consistency      = 1 − (max(score_i) − min(score_i)) / 100  — how much the available signals agree (1.0 if only one signal is available)
confidence       = evidenceCoverage × consistency
```

This mirrors the comparable-sales engine's evidence-coverage correction
exactly (see `docs/` git history / Batch 3A): coverage and confidence are
two distinct, both-necessary honesty signals, multiplied together so low
coverage or low agreement both honestly suppress confidence.

### Status thresholds (per category)

| Condition | Status |
|---|---|
| Zero signals available | `insufficient_data` |
| `evidenceCoverage < 0.34` | `insufficient_data` |
| `confidence < 0.5` (coverage OK) | `low_confidence` |
| Otherwise | `scored` |

`0.34` (`MIN_CATEGORY_EVIDENCE_COVERAGE`) and `0.5`
(`LOW_CONFIDENCE_THRESHOLD`) are shared across every category and the
overall score, for consistency.

### Likely range

Whenever a category (or the overall score) has a non-null `score`, it also
gets a `likelyRange`:

- `status: "scored"` → ±5 points (`SCORE_RANGE_SPREAD_SCORED`)
- `status: "low_confidence"` → ±12 points (`SCORE_RANGE_SPREAD_LOW_CONFIDENCE`)

clamped to the valid 0–100 scale.

---

## 3. Category formulas

### Cash Flow

| Signal | Weight | Available when | Formula |
|---|---|---|---|
| `monthlyCashFlow` | 0.7 | `financials.monthlyCashFlow.status === "calculated"` | Linear scale of monthly cash flow from **−$200 → 0** to **$600 → 100** |
| `cashOnCashReturn` | 0.3 | `financials.cashOnCashReturn.status === "calculated"` | Linear scale of CoC return from **0% → 0** to **12% → 100** |

### Risk

Higher score = **lower** risk.

| Signal | Weight | Available when | Formula |
|---|---|---|---|
| `condition` | 0.3 | `property.condition` fact is present | poor→0, fair→33, good→67, excellent→100 |
| `compsConfidence` | 0.4 | comps result has a non-null `confidence` | `comps.confidence × 100` (directly reuses the comps engine's own confidence number) |
| `vacancyAssumption` | 0.3 | `profile.vacancyRatePercent` has a value | `100 −` linear scale of vacancy% from **0% → 0** to **20% → 100** |

### Appreciation

| Signal | Weight | Available when | Formula |
|---|---|---|---|
| `compsValueGap` | **0.7** *(Batch 4A: was 0.5)* | comps `estimatedFairValue` and property `price` both known, price > 0 | gap% `= (estimatedFairValue − price) / price × 100`; linear scale from **−10% → 0** to **20% → 100** |
| `propertyAge` | **0.3** *(Batch 4A: was 0.5)* | `property.yearBuilt` known | age `= asOfDate.year − yearBuilt`; `100 −` linear scale of age from **0 years → 0** to **100 years → 100** |

**Property age is an explicitly unvalidated v1 heuristic proxy** — there is
no established causal relationship between a property's age and its future
appreciation. Its weight was deliberately reduced to 0.3, below
`MIN_CATEGORY_EVIDENCE_COVERAGE` (0.34), specifically so **property age
alone can never produce a `"scored"` Appreciation result** — with only the
age signal available, evidenceCoverage = 0.3 < 0.34, so the category
correctly falls back to `insufficient_data` rather than reporting a number
built entirely on this weak proxy. `compsValueGap` alone (0.7 coverage)
remains legitimate standalone evidence and can still produce a scored
result.

### Flip Potential

| Signal | Weight | Available when | Formula |
|---|---|---|---|
| `compsValueGap` | 0.6 | same gap% as Appreciation | linear scale from **0% → 0** to **25% → 100** (a bigger immediate spread matters more for flips than for buy-and-hold appreciation) |
| `condition` | 0.4 | `property.condition` fact is present | poor→100, fair→67, good→33, excellent→0 (worse condition = more value-add upside) |

**Flip Potential can never report status `"scored"` in Milestone 4 (Batch
4A correction).** Even when both signals are fully available and in
complete agreement, the category is capped at `"low_confidence"` — the
computed `score` and `evidenceCoverage` are preserved exactly, but the
status, `confidence` (capped at ≤0.5), and `likelyRange` (widened to the
low-confidence spread) are forced. This exists because the v1 signal set
has **no renovation cost, holding cost, selling cost, or after-repair value
(ARV) data at all** — dimensions WEBSITE_SPEC.md's flip-analysis section
requires — so full confidence would misrepresent how little of real flip
economics this category actually captures. Every Flip Potential result with
a non-null score carries this caveat verbatim in its `reasoning`:
*"Flip potential is capped at low confidence in Milestone 4 v1: renovation
costs, holding costs, selling costs, and after-repair value (ARV) are not
yet modeled."*

### Beginner Suitability

| Signal | Weight | Available when | Formula |
|---|---|---|---|
| `riskCategory` | 0.5 | Risk category itself produced a score | reuses the Risk category's own 0–100 score |
| `cashFlowCategory` | 0.3 | Cash Flow category itself produced a score | reuses the Cash Flow category's own 0–100 score |
| `propertyComplexity` | 0.2 | `property.propertyType` is known and mappable | single-family/condo/townhouse→100, duplex→70, triplex→50, fourplex→30 |

### Balanced Deal Quality

| Signal | Weight | Available when | Formula |
|---|---|---|---|
| `cashFlowCategory` | 0.4 | Cash Flow category produced a score | reuses that score |
| `riskCategory` | 0.3 | Risk category produced a score | reuses that score |
| `appreciationCategory` | 0.3 | Appreciation category produced a score | reuses that score |

Beginner Suitability and Balanced Deal Quality are **second-tier composite
categories** — they're computed after Cash Flow, Risk, and Appreciation, and
reuse those categories' own finished scores as signals (with the same
"unavailable when the underlying category has no score" rule as every other
signal).

**They are standalone informational/strategy scores (Batch 4A).** Both are
fully calculated and displayed to the user exactly as before, but neither
carries any weight in the Overall Investor Score (`weightInOverall: 0` in
`CODE_DEFAULT_RUBRIC`) — see section 4. Because each is itself built from
Cash Flow's, Risk's, and/or Appreciation's own scores, giving them a
*separate* slot in the overall weighting would count that same underlying
evidence more than once.

### Section 8 Suitability

**Always `not_applicable`** in Milestone 4. The real Section 8 analysis
module does not exist until Milestone 8 (IMPLEMENTATION_PLAN.md) — this
category never returns a numerical verdict, and carries `weightInOverall: 0`
so it can never influence the Overall Investor Score.

---

## 4. Overall Investor Score

Combines exactly **four** combinable categories — **Cash Flow, Risk,
Appreciation, and Flip Potential** (Batch 4A). Beginner Suitability,
Balanced Deal Quality, and Section 8 Suitability never contribute (each
carries `weightInOverall: 0`). Each combinable category's `weightInOverall`
(documented in `rubric.ts`, `CODE_DEFAULT_RUBRIC`):

| Category | Weight in overall |
|---|---|
| Cash flow | 0.35 |
| Risk | 0.30 |
| Appreciation | 0.20 |
| Flip potential | 0.15 |
| Beginner suitability | 0 *(standalone only — see section 3)* |
| Balanced deal quality | 0 *(standalone only — see section 3)* |
| Section 8 suitability | 0 *(always not_applicable)* |
| **Total (combinable four)** | **1.00** |

**Why only four, and why this is not the same "renormalize the available
ones" pattern used elsewhere:** a Milestone 4 Part 1 audit found that the
previous six-category version gave Cash Flow, Risk, and Appreciation
*additional*, undocumented influence through Beginner Suitability and
Balanced Deal Quality (both built from those same three categories' scores)
— their effective weight (39% / 29.5% / 19.5%) was materially higher than
their labeled weight (30% / 20% / 15%). Removing Beginner Suitability and
Balanced Deal Quality from the overall combination entirely — rather than
just documenting the discrepancy — is how this rubric now guarantees the
table above **is** the actual effective weighting, not just the labeled one.

Only categories with a non-null `score` (status `scored` or
`low_confidence`) **contribute**. The result reports exactly which did
(`contributingCategories`) and which didn't, with why
(`unavailableCategories: { category, status }[]`, which always includes
Section 8's `not_applicable`; Beginner Suitability and Balanced Deal
Quality only appear here if THEY happen to be `insufficient_data`, not
merely because they're non-combinable).

```
evidenceCoverage        = Σ(weightInOverall of contributing categories)
rawScore                 = Σ(weightInOverall_i × score_i) / evidenceCoverage   (contributing i only)
averageCategoryConfidence = mean(confidence of contributing categories)
confidence                = evidenceCoverage × averageCategoryConfidence
```

### Overall status — the anti-false-confidence guard

| Condition | Status |
|---|---|
| Zero contributing categories | `insufficient_data` |
| `evidenceCoverage < 0.34` | `insufficient_data` |
| Fewer than **3 of the 4** contributing categories, OR `confidence < 0.5` | `low_confidence` |
| Otherwise | `scored` |

The **"fewer than 3 of 4 contributing categories"** rule exists specifically
so that one or two available (even high-scoring) categories can never be
renormalized into a falsely `"scored"`/confident overall figure — the count
check is independent of, and in addition to, the coverage/confidence math.
Since Flip Potential itself is capped at `"low_confidence"` (never
`"scored"`) but still carries a real, non-null score, it still counts as a
"contributing" category toward this gate and toward `rawScore` — only its
own displayed status is forced.

`likelyRange` follows the same ±5 / ±12 point rule as categories.

---

## 5. Recommendation label

Deterministic, derived **only** from `overall.score` — never from any other
side information, and never using language implying a guarantee:

| `overall.score` | Label |
|---|---|
| `null` (insufficient_data) | `Insufficient data` |
| ≥ 75 | `Strong candidate` |
| ≥ 55 | `Worth further review` |
| ≥ 35 | `Mixed deal` |
| < 35 | `Higher-risk deal` |

No label ever uses "guaranteed," "certain," "approved," or similar language.

---

## 6. Limitations of the v1 rubric

- Weights and thresholds are initial estimates, not statistically validated
  against real outcomes. They are administrator-configurable in principle
  (via the `ScoringRubricSource` interface) but not yet exposed in any admin
  UI — Milestone 4 ships `CodeDefaultRubricSource` only.
- Several signals (condition, comps-implied value gap) depend on data that
  is honestly absent for most Milestone 4 mock properties (no listing
  currently reports `condition`), so `evidenceCoverage` — and therefore
  `confidence` — will often be lower than a mature production model would
  achieve with richer source data.
- The "likely range" is a fixed-point-spread heuristic (±5 / ±12 points),
  not a statistically derived confidence interval.
- Beginner Suitability and Balanced Deal Quality reuse other categories'
  scores as inputs; a systematic bias in an upstream category (e.g. Risk)
  propagates into both. They no longer feed back into the Overall Investor
  Score (Batch 4A), but this internal reuse still means they are not fully
  independent of each other or of the base categories.
- Section 8 suitability is not modeled at all yet — it is structurally
  `not_applicable`, not a placeholder guess.
- **Vacancy assumption (Risk category) is currently usually a fixed
  `default_assumption`**, not market- or property-specific evidence — most
  Milestone 4 mock properties carry the same generic vacancy-rate default,
  so this signal's 0.3 weight in Risk currently contributes real weight
  without much real differentiation between properties. It will become more
  meaningful once vacancy estimates are genuinely market-derived.
- **Property age (Appreciation category) is an unvalidated proxy.** There is
  no established causal relationship between a property's age and its
  future appreciation; its weight was reduced to 0.3 specifically so it can
  never alone produce a scored result (see section 3), but even combined
  with `compsValueGap` it remains a heuristic, not a market-research-backed
  signal.
- **Flip Potential lacks full renovation economics in v1.** It has no
  renovation cost, holding cost, selling cost, or after-repair value (ARV)
  signal at all, so it is permanently capped at `"low_confidence"` (see
  section 3) regardless of how complete its two available signals are.

## 7. Statement of determinism

This entire rubric is implemented as deterministic application code
(`src/lib/scoring/engine.ts`, `src/lib/scoring/rubric.ts`). No AI model
generates, adjusts, or influences any score, weight, or threshold. Given the
same inputs and the same `asOfDate`, `scoreProperty` always returns the
exact same output.
