import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent, waitFor, act } from "@testing-library/react";

/**
 * Isolated in its own file because it mocks `maplibre-gl` (jsdom has no
 * Canvas/WebGL — see investor-search-map.test.tsx for the isolated
 * component tests). This file covers the Map/Split *integration* with the
 * full `InvestorSearchClient` tree: view switching, URL restoration,
 * marker<->Quick View synchronization, and search-execution behavior —
 * everything that only makes sense to test with the real client, not the
 * map component in isolation. Every other investor-search UI test in this
 * suite exercises the real engine directly; this file does too, only the
 * map library itself is mocked.
 */

vi.mock("next/navigation", () => ({ usePathname: () => "/investor-search" }));

const { mapInstances, markerInstances } = vi.hoisted(() => ({
  mapInstances: [] as Array<{
    handlers: Record<string, Array<(e?: { error?: Error }) => void>>;
    remove: ReturnType<typeof vi.fn>;
    jumpTo: ReturnType<typeof vi.fn>;
    fitBounds: ReturnType<typeof vi.fn>;
    addControl: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
  }>,
  markerInstances: [] as Array<{
    element: HTMLElement;
    removed: boolean;
    setLngLat: (c: [number, number]) => unknown;
    addTo: (m: { container: HTMLElement | null }) => unknown;
    remove: () => void;
    getElement: () => HTMLElement;
  }>,
}));

vi.mock("maplibre-gl", () => {
  class MockMap {
    handlers: Record<string, Array<(e?: { error?: Error }) => void>> = {};
    // Batch 5A-1a: real MapLibre inserts each Marker's element into the
    // map's own (real) container, which is why `document.body.contains(...)`
    // finds it — captured here so `MockMarker.addTo` can faithfully do the
    // same against the real React-rendered container div.
    container: HTMLElement | null = null;
    // Batch 5A-1b (Finding 6): a real, detached <canvas> — genuinely an
    // EventTarget, matching the real DOM API the production code depends
    // on for detecting WebGL context loss.
    canvas: HTMLCanvasElement = document.createElement("canvas");
    remove = vi.fn();
    jumpTo = vi.fn();
    fitBounds = vi.fn();
    addControl = vi.fn();
    getCanvas = vi.fn(() => this.canvas);
    on = vi.fn((event: string, cb: (e?: { error?: Error }) => void) => {
      (this.handlers[event] ??= []).push(cb);
    });
    // Batch 5A-3 (Finding 4): mirrors the real `Map#off`'s contract.
    off = vi.fn((event: string, cb: (e?: { error?: Error }) => void) => {
      this.handlers[event] = (this.handlers[event] ?? []).filter((h) => h !== cb);
    });
    constructor(options?: { container?: HTMLElement }) {
      this.container = options?.container ?? null;
      mapInstances.push(this);
    }
  }

  class MockMarker {
    element: HTMLElement;
    removed = false;
    constructor(options: { element: HTMLElement }) {
      this.element = options.element;
    }
    setLngLat() {
      return this;
    }
    addTo(map: { container: HTMLElement | null }) {
      // Real MapLibre appends each marker's element into the map's DOM —
      // faithfully reproduced here so focus-restoration's
      // `document.body.contains(...)` check behaves the same in tests as in
      // a real browser (Batch 5A-1a, Finding 7).
      map.container?.appendChild(this.element);
      markerInstances.push(this);
      return this;
    }
    remove() {
      this.removed = true;
      this.element.remove();
    }
    getElement() {
      return this.element;
    }
  }

  class MockNavigationControl {}
  class MockLngLatBounds {
    extend() {
      return this;
    }
  }

  const moduleShape = { Map: MockMap, Marker: MockMarker, NavigationControl: MockNavigationControl, LngLatBounds: MockLngLatBounds };
  return { ...moduleShape, default: moduleShape };
});

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));

import { InvestorSearchClient } from "@/components/investor-search/investor-search-client";
import { DEFAULT_SEARCH_URL_STATE } from "@/components/investor-search/search-url-state";
import { runInvestorSearch } from "@/lib/investor-search/search-action";
import * as searchActionModule from "@/lib/investor-search/search-action";
import { PROPERTY_FIXTURES } from "@/lib/property-data/fixtures/properties";
import type { InvestorSearchResponse } from "@/types/investor-search";
import type { PropertyPhoto } from "@/types/property";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

async function initialResponse(): Promise<InvestorSearchResponse> {
  return runInvestorSearch({ asOfDate: ASOF });
}

function emptyPhotos(): Record<string, PropertyPhoto[]> {
  return Object.fromEntries(PROPERTY_FIXTURES.map((f) => [f.id, []]));
}

async function renderClient() {
  const response = await initialResponse();
  render(<InvestorSearchClient initialResponse={response} photosById={emptyPhotos()} initialUrlState={DEFAULT_SEARCH_URL_STATE} />);
}

function resetUrl() {
  window.history.replaceState(null, "", "/investor-search");
}

function markerFor(addressLine1: string) {
  return markerInstances.find((m) => m.element.getAttribute("aria-label")?.includes(addressLine1));
}

/** InvestorSearchMap gates marker/camera setup on the map's "load" event — never fired automatically by the mock, so tests trigger it explicitly once the map instance exists. */
function fireMapLoad() {
  const map = mapInstances[mapInstances.length - 1];
  act(() => {
    map.handlers.load?.forEach((cb) => cb());
  });
}

beforeEach(() => {
  mapInstances.length = 0;
  markerInstances.length = 0;
  resetUrl();
});

describe("InvestorSearchClient — Map/Split view switching (Batch 4B)", () => {
  it("defaults to Grid unless URL state says otherwise", async () => {
    await renderClient();
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switching to Map view renders the map and never reruns the search", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Map" }));

    await waitFor(() => expect(mapInstances).toHaveLength(1));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("switching to Split view renders both the results list and the map, and never reruns the search", async () => {
    await renderClient();
    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Split" }));

    await waitFor(() => expect(mapInstances).toHaveLength(1));
    expect(screen.getByRole("list", { name: "Search results list" })).toBeInTheDocument();
    expect(screen.getByText("514 Maple Street")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("preserves the view mode in the URL and restores Map/Split from a popstate navigation", async () => {
    await renderClient();

    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("view")).toBe("map"));

    window.history.pushState(null, "", "/investor-search?view=split");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("list", { name: "Search results list" })).toBeInTheDocument();
  });

  it("falls back safely to Grid for an invalid view value restored from the URL", async () => {
    await renderClient();
    window.history.pushState(null, "", "/investor-search?view=carousel");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true"));
  });
});

describe("InvestorSearchClient — marker and Quick View synchronization (Batch 4B)", () => {
  it("clicking a marker opens the correct Quick View", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const marker = markerFor("514 Maple Street");
    expect(marker).toBeDefined();
    fireEvent.click(marker!.element);

    expect(await screen.findByRole("dialog", { name: /514 Maple Street/ })).toBeInTheDocument();
  });

  it("opening Quick View from a card selects the matching marker in Split view", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const list = screen.getByRole("list", { name: "Search results list" });
    const card = within(list).getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Quick view" }));

    await screen.findByRole("dialog", { name: /514 Maple Street/ });
    const marker = markerFor("514 Maple Street");
    expect(marker!.element.getAttribute("aria-pressed")).toBe("true");
  });

  it("closing Quick View clears marker selection", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const marker = markerFor("514 Maple Street")!;
    fireEvent.click(marker.element);
    const dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });
    expect(marker.element.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(marker.element.getAttribute("aria-pressed")).toBe("false");
  });

  it("never re-runs the search when a marker is clicked", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const spy = vi.spyOn(searchActionModule, "runInvestorSearch");
    spy.mockClear();
    fireEvent.click(markerFor("514 Maple Street")!.element);
    await screen.findByRole("dialog");

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("a filter change updates the map markers", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));
    const before = markerInstances.filter((m) => !m.removed).length;

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "100000" } });
    await waitFor(() => expect(screen.queryByText("10 properties found")).not.toBeInTheDocument());

    await waitFor(() => {
      const after = markerInstances.filter((m) => !m.removed).length;
      expect(after).toBeLessThan(before);
    });
  });

  it("clears the selection honestly when the selected property leaves the result set", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const willowMarker = markerFor("1206 Willow Bend"); // $215,000
    expect(willowMarker).toBeDefined();
    act(() => {
      fireEvent.click(willowMarker!.element);
    });
    await screen.findByRole("dialog", { name: /1206 Willow Bend/ });

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("InvestorSearchClient — Quick View marker/card focus restoration (Batch 5A-1a, Finding 7)", () => {
  it("opening from a marker in Map view and closing returns focus to that exact marker element", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const marker = markerFor("514 Maple Street")!;
    fireEvent.click(marker.element);
    const dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });

    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(document.activeElement).toBe(marker.element);
  });

  it("opening from a card in Split view (a marker for the same property also exists) closing returns focus to the card button, not the marker", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const list = screen.getByRole("list", { name: "Search results list" });
    const card = within(list).getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    const cardTrigger = within(card).getByRole("button", { name: "Quick view" });
    fireEvent.click(cardTrigger);
    const dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });

    const marker = markerFor("514 Maple Street")!;
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(document.activeElement).toBe(cardTrigger);
    expect(document.activeElement).not.toBe(marker.element);
    void dialog;
  });

  it("opening from a marker, then a filter change removes that property: focus falls back to the active view-mode button, not document.body", async () => {
    await renderClient();
    fireEvent.click(screen.getByRole("button", { name: "Map" }));
    await waitFor(() => expect(mapInstances).toHaveLength(1));
    fireMapLoad();
    await waitFor(() => expect(markerInstances.length).toBeGreaterThan(0));

    const willowMarker = markerFor("1206 Willow Bend")!; // $215,000
    fireEvent.click(willowMarker.element);
    await screen.findByRole("dialog", { name: /1206 Willow Bend/ });

    fireEvent.change(screen.getByLabelText("Maximum price ($)"), { target: { value: "150000" } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Map" }));
  });

  it("opening from a card, then switching to Map view (card no longer rendered) before closing: focus falls back to the active view-mode button", async () => {
    await renderClient();
    const card = screen.getByRole("heading", { name: "514 Maple Street" }).closest("article")!;
    const cardTrigger = within(card).getByRole("button", { name: "Quick view" });
    fireEvent.click(cardTrigger);
    const dialog = await screen.findByRole("dialog", { name: /514 Maple Street/ });

    fireEvent.click(screen.getByRole("button", { name: "Map" })); // card is no longer rendered once in Map view
    await waitFor(() => expect(mapInstances).toHaveLength(1));

    fireEvent.click(within(dialog).getByRole("button", { name: "Close quick view" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Map" }));
  });
});

describe("InvestorSearchClient — responsive default view mounts the map exactly once (Batch 5A-2, Finding 4)", () => {
  it("resolving to Split on a fresh desktop-width load triggers exactly one InvestorSearchMap/maplibregl.Map instantiation, never a mount-then-remount", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    try {
      await renderClient();
      await waitFor(() => expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true"));
      await waitFor(() => expect(mapInstances).toHaveLength(1));
      // Give any further microtask/effect churn a turn, then confirm no second instance ever appears.
      await new Promise((r) => setTimeout(r, 0));
      expect(mapInstances).toHaveLength(1);
    } finally {
      window.matchMedia = original;
    }
  });
});
