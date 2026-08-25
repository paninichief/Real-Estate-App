import { test, expect, type Page } from "@playwright/test";

/**
 * Full Investor Analysis journey (Milestone 4 Part 3, CP7 + corrective
 * checkpoint) — Investor Search → Quick View → the dedicated
 * `/property/[propertyId]/investor` route (or the general
 * `/property/[propertyId]` route) → browser Back/Forward, exercising the
 * real deterministic search engine, scoring/financial/comps engines, and
 * mock fixtures end to end (no mocks in this file, unlike the map/marker
 * unit tests). Never asserts on AI, My Deals, Section 8 verification, or any
 * later-milestone feature.
 *
 * Corrective-checkpoint note: the three outbound links this file exercises
 * (Quick View's two CTAs, ResultCard's own address link) are now plain
 * native `<a>` elements, not `next/link` — see the rationale in
 * quick-view-panel.tsx/result-card.tsx. That means every cross-route hop in
 * this file is a REAL document navigation in both directions, which is
 * exactly what these tests now prove restores Investor Search's exact
 * `q=`/`view=`/`sort=`/filter/`qv=` URL state on Back — the defect this
 * checkpoint fixes. `investor-search-client.tsx` itself, and all of its
 * `pushState`/`replaceState`/`popstate` logic, are unmodified.
 */

/** Every param this journey establishes, read directly off the live URL — order-independent, so this doesn't
 * assert on Investor Search's own param-ordering choices, only on the actual encoded values. */
function readSearchState(url: string) {
  const params = new URL(url).searchParams;
  return {
    q: params.get("q"),
    view: params.get("view"),
    sort: params.get("sort"),
    minPrice: params.get("minPrice"),
    qv: params.get("qv"),
  };
}

/** Establishes a rich, multi-part Investor Search state — query, explicit view, sort, and one filter — the exact
 * kind of state that must survive a cross-route Back. Returns once all of it is reflected in the URL. */
async function establishSearchState(page: Page) {
  await page.goto("/investor-search?view=grid");

  await page.getByLabel("Describe what you're looking for").fill("Detroit");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/[?&]q=Detroit/);

  await page.getByLabel("Sort by").selectOption("monthly_cash_flow");
  await expect(page).toHaveURL(/[?&]sort=monthly_cash_flow/);

  await page.getByLabel("Minimum price ($)").fill("50000");
  await expect(page).toHaveURL(/[?&]minPrice=50000/);
}

test.describe("Full Investor Analysis journey", () => {
  // CP7 investigation finding: this file is sensitive to Next dev mode's on-demand Turbopack route compilation
  // racing against client-side navigation/parallel workers cold-compiling different routes against the same
  // shared dev server at once (an artifact of `next dev`, not of production or of the corrective fix below).
  // Serial mode for this file only — scoped here, not in the shared playwright.config.ts.
  test.describe.configure({ mode: "serial" });

  test("Investor Search → Quick View → View Full Investor Analysis → Back restores exact state → Forward returns to the destination", async ({
    page,
    request,
  }) => {
    await request.get("/investor-search");
    await request.get("/property/prop-maple-514/investor");

    await establishSearchState(page);

    const card = page.locator("article", { hasText: "514 Maple Street" });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Quick view" }).click();
    const dialog = page.getByRole("dialog", { name: /514 Maple Street/ });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/[?&]qv=prop-maple-514/);

    // 4. Record the exact Investor Search URL immediately before leaving.
    const searchStateBeforeLeaving = readSearchState(page.url());
    expect(searchStateBeforeLeaving).toEqual({ q: "Detroit", view: "grid", sort: "monthly_cash_flow", minPrice: "50000", qv: "prop-maple-514" });

    // 5-6. Click View Full Investor Analysis; confirm the investor-analysis route loads.
    const investorAnalysisLink = dialog.getByRole("link", { name: "View Full Investor Analysis" });
    await expect(investorAnalysisLink).toHaveAttribute("href", "/property/prop-maple-514/investor");
    await investorAnalysisLink.click();
    await page.waitForURL(/\/property\/prop-maple-514\/investor$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("514 Maple Street, Detroit, MI 48214");
    const destinationUrl = page.url();

    // 7-8. Browser Back; assert the exact Investor Search URL is restored (q=, view=, sort=, minPrice=, qv=).
    await page.goBack();
    await page.waitForURL(/\/investor-search/);
    expect(readSearchState(page.url())).toEqual(searchStateBeforeLeaving);

    // 9. Assert the search UI itself reflects the restored state, not just the URL.
    await expect(page.getByLabel("Describe what you're looking for")).toHaveValue("Detroit");
    await expect(page.getByLabel("Sort by")).toHaveValue("monthly_cash_flow");
    await expect(page.getByLabel("Minimum price ($)")).toHaveValue("50000");

    // 10. Assert Quick View is restored for the correct property.
    await expect(page.getByRole("dialog", { name: /514 Maple Street/ })).toBeVisible();

    // 11-12. Browser Forward; confirm it returns to the same investor-analysis destination.
    await page.goForward();
    await page.waitForURL(/\/property\/prop-maple-514\/investor$/);
    expect(page.url()).toBe(destinationUrl);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("514 Maple Street, Detroit, MI 48214");
  });

  test("Investor Search → Quick View → View full property details → Back restores exact state → Forward returns to the destination", async ({
    page,
    request,
  }) => {
    await request.get("/investor-search");
    await request.get("/property/prop-maple-514");

    await establishSearchState(page);

    const card = page.locator("article", { hasText: "514 Maple Street" });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Quick view" }).click();
    const dialog = page.getByRole("dialog", { name: /514 Maple Street/ });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/[?&]qv=prop-maple-514/);

    const searchStateBeforeLeaving = readSearchState(page.url());
    expect(searchStateBeforeLeaving).toEqual({ q: "Detroit", view: "grid", sort: "monthly_cash_flow", minPrice: "50000", qv: "prop-maple-514" });

    const propertyDetailsLink = dialog.getByRole("link", { name: "View full property details" });
    await expect(propertyDetailsLink).toHaveAttribute("href", "/property/prop-maple-514");
    await propertyDetailsLink.click();
    await page.waitForURL(/\/property\/prop-maple-514$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("514 Maple Street, Detroit, MI 48214");
    const destinationUrl = page.url();

    await page.goBack();
    await page.waitForURL(/\/investor-search/);
    expect(readSearchState(page.url())).toEqual(searchStateBeforeLeaving);

    await expect(page.getByLabel("Describe what you're looking for")).toHaveValue("Detroit");
    await expect(page.getByLabel("Sort by")).toHaveValue("monthly_cash_flow");
    await expect(page.getByLabel("Minimum price ($)")).toHaveValue("50000");
    await expect(page.getByRole("dialog", { name: /514 Maple Street/ })).toBeVisible();

    await page.goForward();
    await page.waitForURL(/\/property\/prop-maple-514$/);
    expect(page.url()).toBe(destinationUrl);
  });

  test("Investor Search → ResultCard address link (no Quick View) → Back restores exact state", async ({ page, request }) => {
    await request.get("/investor-search");
    await request.get("/property/prop-oak-812");

    await establishSearchState(page);

    // No Quick View opened this time — qv= is genuinely absent, proving restoration doesn't depend on it.
    const searchStateBeforeLeaving = readSearchState(page.url());
    expect(searchStateBeforeLeaving).toEqual({ q: "Detroit", view: "grid", sort: "monthly_cash_flow", minPrice: "50000", qv: null });

    const card = page.locator("article", { hasText: "812 Oak Avenue" });
    await expect(card).toBeVisible();
    const addressLink = card.getByRole("link", { name: "812 Oak Avenue" });
    await expect(addressLink).toHaveAttribute("href", "/property/prop-oak-812");
    await addressLink.click();
    await page.waitForURL(/\/property\/prop-oak-812$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("812 Oak Avenue, Detroit, MI 48207");

    await page.goBack();
    await page.waitForURL(/\/investor-search/);
    expect(readSearchState(page.url())).toEqual(searchStateBeforeLeaving);

    await expect(page.getByLabel("Describe what you're looking for")).toHaveValue("Detroit");
    await expect(page.getByLabel("Sort by")).toHaveValue("monthly_cash_flow");
    await expect(page.getByLabel("Minimum price ($)")).toHaveValue("50000");
    // No Quick View dialog should reappear — none was open when we left.
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("off-market property shows honest off-market wording throughout the Full Investor Analysis page", async ({ page }) => {
    await page.goto("/property/prop-oak-812/investor");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("812 Oak Avenue, Detroit, MI 48207");
    await expect(page.getByRole("status")).toContainText("Off-market property");
    const topSummary = page.getByRole("region", { name: "Top summary" });
    // Exact match: "Price on record" is also a substring of the neighboring "Estimated fair value versus price on
    // record" label and the "$X below price on record" value.
    await expect(topSummary.getByText("Price on record", { exact: true })).toBeVisible();
    await expect(topSummary.getByText("Asking price", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/This property is off-market/)).toBeVisible();
  });

  test("desktop side navigation expands a section, moves focus to its heading, and marks it current", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/property/prop-maple-514/investor");

    const nav = page.getByRole("navigation", { name: "Analysis sections" });
    await expect(nav).toBeVisible();
    // The mobile selector must not also be visible at this width.
    await expect(page.getByLabel("Jump to section")).toBeHidden();

    const navButton = nav.getByRole("button", { name: "Financial Performance" });
    const heading = page.getByRole("heading", { level: 2, name: "Financial Performance" });
    const toggle = heading.getByRole("button", { name: "Financial Performance" });

    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await navButton.click();

    await expect(toggle).toHaveAttribute("aria-expanded", "true"); // accordion expand/collapse interaction
    await expect(navButton).toHaveAttribute("aria-current", "true");
    await expect(heading).toBeFocused();

    // Collapse it again via its own disclosure button.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("mobile section selector jumps to and expands a section", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/property/prop-maple-514/investor");

    await expect(page.getByRole("navigation", { name: "Analysis sections" })).toBeHidden();
    const select = page.getByLabel("Jump to section");
    await expect(select).toBeVisible();

    const heading = page.getByRole("heading", { level: 2, name: "Data Sources" });
    const toggle = heading.getByRole("button", { name: "Data Sources" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await select.selectOption("data-sources");

    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(select).toHaveValue("data-sources");
  });
});
