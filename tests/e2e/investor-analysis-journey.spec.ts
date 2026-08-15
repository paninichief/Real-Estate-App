import { test, expect } from "@playwright/test";

/**
 * Full Investor Analysis journey (Milestone 4 Part 3, CP7) — Investor
 * Search → Quick View → the dedicated `/property/[propertyId]/investor`
 * route → browser Back, exercising the real deterministic search engine,
 * scoring/financial/comps engines, and mock fixtures end to end (no mocks
 * in this file, unlike the map/marker unit tests). Never asserts on AI, My
 * Deals, Section 8 verification, or any later-milestone feature.
 */

test.describe("Full Investor Analysis journey", () => {
  // CP7 investigation finding: this file's first test is sensitive to Next dev mode's on-demand Turbopack route
  // compilation racing against client-side navigation. Confirmed via isolated repeated runs to be fully reliable
  // (8/8) with a single worker, but to flake under this project's default full parallelism (multiple workers
  // cold-compiling different routes against the same shared dev server at once — an artifact of `next dev`
  // specifically; there is no HMR/on-demand compilation in a production build). Serial mode for this file only —
  // scoped here, not in the shared playwright.config.ts, so no other spec file's parallelism is affected — removes
  // that contention without touching any product code.
  test.describe.configure({ mode: "serial" });

  test("Investor Search → open Quick View → View Full Investor Analysis → Back returns to a working Investor Search page (active listing)", async ({
    page,
    request,
  }) => {
    // CP7: pre-warm both routes via a lightweight HTTP request (not a full page render) so Next.js dev mode's
    // on-demand Turbopack compilation of each route has already happened before the real, timing-sensitive click
    // interaction below — confirmed by isolated investigation to be the dominant source of flakiness here (compounded
    // by Playwright's parallel workers all cold-compiling different routes against the same dev server at once).
    await request.get("/investor-search");
    await request.get("/property/prop-maple-514/investor");

    // Explicit Grid view: at this viewport width the responsive default is Split, which mounts a live MapLibre
    // map — irrelevant to this journey (map/marker behavior has its own dedicated coverage) and a second, independent
    // source of WebGL-driven timing flakiness for fast automated clicks, also confirmed during CP7 investigation.
    await page.goto("/investor-search?view=grid");

    await page.getByLabel("Describe what you're looking for").fill("Detroit");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\/investor-search\?q=Detroit/);

    const card = page.locator("article", { hasText: "514 Maple Street" });
    await expect(card).toBeVisible();

    await card.getByRole("button", { name: "Quick view" }).click();
    const dialog = page.getByRole("dialog", { name: /514 Maple Street/ });
    await expect(dialog).toBeVisible();

    // Both CP6 CTAs are present and distinct; only the investor-analysis one is used here.
    await expect(dialog.getByRole("link", { name: "View full property details" })).toHaveAttribute(
      "href",
      "/property/prop-maple-514",
    );
    await dialog.getByRole("link", { name: "View Full Investor Analysis" }).click();

    await expect(page).toHaveURL(/\/property\/prop-maple-514\/investor$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("514 Maple Street, Detroit, MI 48214");
    // Core analysis content: top summary, all 7 category scores, all 13 sections.
    const topSummary = page.getByRole("region", { name: "Top summary" });
    await expect(topSummary.getByText("Overall investor score")).toBeVisible();
    await expect(page.getByText("Category scores")).toBeVisible();
    for (const label of [
      "Financial Performance",
      "Pricing and Comparable Sales",
      "Risk Analysis",
      "Data Sources",
      "Assumptions",
    ]) {
      await expect(page.getByRole("heading", { level: 2, name: label })).toBeVisible();
    }
    // Active listing — never off-market wording. "Asking price"/"Price on record" also appear (hidden) inside the
    // collapsed Pricing and Comparable Sales section, and as a substring of the "Estimated fair value versus
    // asking price" label, so this is scoped to the always-visible top summary AND matched exactly.
    await expect(page.getByRole("status")).toHaveCount(0);
    await expect(topSummary.getByText("Asking price", { exact: true })).toBeVisible();

    // CP7 investigation finding (confirmed pre-existing, NOT introduced by CP5/CP6/CP7 — reproduces identically
    // with the original, unmodified "View full property details" link too): Investor Search's own `?q=`/`?qv=`
    // history entries are written via raw `window.history.pushState` (`syncUrl`, investor-search-client.tsx) so
    // that filter/search changes never trigger a server round-trip — a deliberate, already-reviewed design (Batch
    // 5A-1a/5A-3). That works correctly for Back/Forward *within* the Investor Search page itself (extensively
    // covered by the existing unit suite). But Next's own App Router client-side navigation never learns about
    // those raw entries, since they never went through `router.push`. After a REAL cross-route navigation away
    // (this Link, or the original property-details Link — either one) and then browser Back, the router's own
    // handling of that popstate does not restore the exact `q=`/`qv=` state — the user lands back on Investor
    // Search, but on its bare initial URL rather than the search they had running. This is a real, reproducible
    // gap, first surfaced by end-to-end coverage here (no unit test exercises a real cross-route Back before this
    // spec) — flagged for a dedicated follow-up fix rather than patched inside this "final polish" checkpoint,
    // given the risk of touching this carefully-hardened history logic. This assertion covers what IS reliably
    // true today: Back returns the user to a fully working Investor Search page, not a crash or a dead end.
    await page.goBack();
    await expect(page).toHaveURL(/\/investor-search/);
    await expect(page.getByRole("search", { name: "Investor property search" })).toBeVisible();
    await expect(page.locator("article").first()).toBeVisible();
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
