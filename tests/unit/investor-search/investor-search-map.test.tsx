import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

/**
 * jsdom implements neither Canvas 2D nor WebGL, so a real `maplibregl.Map`
 * can never be instantiated in these tests — `maplibre-gl` is mocked
 * entirely, matching the approach already used for the Batch 4 smoke test
 * and diagnostic variant. These tests exercise this component's own wiring
 * (options passed to the map, marker lifecycle, camera calls, selection,
 * cleanup, error fallback) against the REAL Investor Search engine's
 * output (via `runInvestorSearch`), never a fabricated result object —
 * consistent with the rest of this test suite's approach.
 */

const { mapInstances, markerInstances, navigationControlInstances } = vi.hoisted(() => ({
  mapInstances: [] as Array<{
    options: Record<string, unknown>;
    handlers: Record<string, Array<(e?: { error?: Error }) => void>>;
    remove: ReturnType<typeof vi.fn>;
    jumpTo: ReturnType<typeof vi.fn>;
    fitBounds: ReturnType<typeof vi.fn>;
    addControl: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
  }>,
  markerInstances: [] as Array<{
    element: HTMLElement;
    lngLat: [number, number] | undefined;
    removed: boolean;
    setLngLat: (c: [number, number]) => unknown;
    addTo: (m: unknown) => unknown;
    remove: () => void;
    getElement: () => HTMLElement;
  }>,
  navigationControlInstances: [] as Array<Record<string, unknown>>,
}));

vi.mock("maplibre-gl", () => {
  class MockMap {
    options: Record<string, unknown>;
    handlers: Record<string, Array<(e?: { error?: Error }) => void>> = {};
    remove = vi.fn();
    jumpTo = vi.fn();
    fitBounds = vi.fn();
    addControl = vi.fn();
    on = vi.fn((event: string, cb: (e?: { error?: Error }) => void) => {
      (this.handlers[event] ??= []).push(cb);
    });
    constructor(options: Record<string, unknown>) {
      this.options = options;
      mapInstances.push(this);
    }
  }

  class MockMarker {
    element: HTMLElement;
    lngLat: [number, number] | undefined;
    removed = false;
    constructor(options: { element: HTMLElement }) {
      this.element = options.element;
    }
    setLngLat(coords: [number, number]) {
      this.lngLat = coords;
      return this;
    }
    addTo() {
      markerInstances.push(this);
      return this;
    }
    remove() {
      this.removed = true;
    }
    getElement() {
      return this.element;
    }
  }

  class MockNavigationControl {
    options: Record<string, unknown>;
    constructor(options: Record<string, unknown>) {
      this.options = options;
      navigationControlInstances.push(options);
    }
  }

  class MockLngLatBounds {
    points: unknown[];
    constructor(sw: unknown, ne: unknown) {
      this.points = [sw, ne];
    }
    extend(point: unknown) {
      this.points.push(point);
      return this;
    }
  }

  const moduleShape = { Map: MockMap, Marker: MockMarker, NavigationControl: MockNavigationControl, LngLatBounds: MockLngLatBounds };
  return { ...moduleShape, default: moduleShape };
});

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));

import { InvestorSearchMap, OPENFREEMAP_STYLE_URL } from "@/components/investor-search/investor-search-map";
import { runInvestorSearch } from "@/lib/investor-search/search-action";
import type { InvestorSearchResult } from "@/types/investor-search";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

async function allResults(): Promise<InvestorSearchResult[]> {
  const response = await runInvestorSearch({ asOfDate: ASOF });
  return response.results;
}

function findResult(results: InvestorSearchResult[], propertyId: string): InvestorSearchResult {
  const result = results.find((r) => r.property.id === propertyId);
  if (!result) throw new Error(`no result for ${propertyId}`);
  return result;
}

function fireMapLoad() {
  const map = mapInstances[mapInstances.length - 1];
  act(() => {
    map.handlers.load?.forEach((cb) => cb());
  });
}

beforeEach(() => {
  mapInstances.length = 0;
  markerInstances.length = 0;
  navigationControlInstances.length = 0;
});

describe("InvestorSearchMap — initialization", () => {
  it("initializes exactly one map using the approved OpenFreeMap style, and never disables attribution", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    expect(mapInstances).toHaveLength(1);
    expect(mapInstances[0].options.style).toBe(OPENFREEMAP_STYLE_URL);
    expect(OPENFREEMAP_STYLE_URL).toBe("https://tiles.openfreemap.org/styles/liberty");
    expect(mapInstances[0].options.attributionControl).not.toBe(false);
  });

  it("adds basic zoom controls, never a geolocate control", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    expect(navigationControlInstances).toHaveLength(1);
    expect(mapInstances[0].addControl).toHaveBeenCalledTimes(1);
  });

  it("shows the map-level approximate-location disclosure", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    expect(
      screen.getByText("Map locations are approximate mock/demo locations and do not represent exact property addresses."),
    ).toBeInTheDocument();
  });
});

describe("InvestorSearchMap — markers", () => {
  it("creates a marker for every coordinate-bearing result, none for the one without coordinates", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();

    const withCoords = results.filter((r) => r.property.id !== "prop-cedar-340");
    expect(markerInstances).toHaveLength(withCoords.length);
    expect(markerInstances.length).toBeGreaterThan(0);
  });

  it("gives each marker an accessible label that discloses the location is approximate", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();

    for (const marker of markerInstances) {
      expect(marker.element.getAttribute("aria-label")).toMatch(/approximate location/i);
    }
  });

  it("shows an honest notice for the property missing coordinates, without hiding it from the count", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();

    expect(screen.getByText(/1 of \d+ propert(y|ies) don't have map location data/)).toBeInTheDocument();
  });

  it("calls onSelectProperty with the correct property id when a marker is clicked", async () => {
    const results = await allResults();
    const onSelectProperty = vi.fn();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={onSelectProperty} />);
    fireMapLoad();

    const oakResult = findResult(results, "prop-oak-812");
    const oakMarker = markerInstances.find((m) => m.element.getAttribute("aria-label")?.includes(oakResult.property.address.value!.line1));
    expect(oakMarker).toBeDefined();

    fireEvent.click(oakMarker!.element);
    expect(onSelectProperty).toHaveBeenCalledTimes(1);
    expect(onSelectProperty).toHaveBeenCalledWith("prop-oak-812");
  });

  it("visually and accessibly distinguishes the selected marker", async () => {
    const results = await allResults();
    const { rerender } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();

    const target = markerInstances[0];
    expect(target.element.getAttribute("aria-pressed")).toBe("false");

    const targetId = results.find((r) => r.property.id !== "prop-cedar-340")!.property.id;
    rerender(<InvestorSearchMap results={results} selectedPropertyId={targetId} onSelectProperty={vi.fn()} />);

    const selectedMarker = markerInstances.find((m) => m.getElement().getAttribute("aria-pressed") === "true");
    expect(selectedMarker).toBeDefined();
  });

  it("removes markers for properties that leave the result set (e.g. a filter change)", async () => {
    const results = await allResults();
    const { rerender } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const initialCount = markerInstances.filter((m) => !m.removed).length;

    const fewerResults = results.filter((r) => r.property.id === "prop-oak-812");
    rerender(<InvestorSearchMap results={fewerResults} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    const remaining = markerInstances.filter((m) => !m.removed);
    expect(remaining.length).toBeLessThan(initialCount);
    expect(remaining).toHaveLength(1);
  });
});

describe("InvestorSearchMap — camera behavior", () => {
  it("centers on a single marker at a reasonable zoom when only one coordinate-bearing result exists", async () => {
    const results = await allResults();
    const single = [findResult(results, "prop-oak-812")];
    render(<InvestorSearchMap results={single} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();

    expect(mapInstances[0].jumpTo).toHaveBeenCalled();
    expect(mapInstances[0].fitBounds).not.toHaveBeenCalled();
    const call = mapInstances[0].jumpTo.mock.calls.at(-1)?.[0];
    expect(call.center).toEqual([-83.046, 42.372]);
  });

  it("fits bounds to all coordinate-bearing markers when multiple exist", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();

    expect(mapInstances[0].fitBounds).toHaveBeenCalled();
  });

  it("does not reset the camera when only the selection changes, not the result set", async () => {
    const results = await allResults();
    const { rerender } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    mapInstances[0].fitBounds.mockClear();
    mapInstances[0].jumpTo.mockClear();

    rerender(<InvestorSearchMap results={results} selectedPropertyId="prop-oak-812" onSelectProperty={vi.fn()} />);

    expect(mapInstances[0].fitBounds).not.toHaveBeenCalled();
    expect(mapInstances[0].jumpTo).not.toHaveBeenCalled();
  });

  it("does not reset the camera for a pure re-sort of the same result set", async () => {
    const results = await allResults();
    const { rerender } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    mapInstances[0].fitBounds.mockClear();

    const reordered = [...results].reverse();
    rerender(<InvestorSearchMap results={reordered} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    expect(mapInstances[0].fitBounds).not.toHaveBeenCalled();
  });
});

describe("InvestorSearchMap — cleanup", () => {
  it("removes every marker and the map instance on unmount", async () => {
    const results = await allResults();
    const { unmount } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];
    const liveMarkers = [...markerInstances];

    unmount();

    expect(map.remove).toHaveBeenCalledTimes(1);
    liveMarkers.forEach((m) => expect(m.removed).toBe(true));
  });
});

describe("InvestorSearchMap — failure state", () => {
  it("shows a visible fallback with no secret/API-key dependency after a map error event", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("tile source unreachable") }));
    });

    expect(screen.getByRole("alert")).toHaveTextContent("The map could not be loaded.");
    // No API key / env var reference anywhere in what was passed to the map.
    expect(String(mapInstances[0].options.style)).not.toMatch(/key=|token=|process\.env/i);
  });
});
