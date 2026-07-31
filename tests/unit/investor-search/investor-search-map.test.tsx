import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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

const { mapInstances, markerInstances, navigationControlInstances, mapConstructorBehavior } = vi.hoisted(() => ({
  mapInstances: [] as Array<{
    options: Record<string, unknown>;
    handlers: Record<string, Array<(e?: { error?: Error }) => void>>;
    canvas: HTMLCanvasElement;
    remove: ReturnType<typeof vi.fn>;
    jumpTo: ReturnType<typeof vi.fn>;
    fitBounds: ReturnType<typeof vi.fn>;
    addControl: ReturnType<typeof vi.fn>;
    getCanvas: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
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
  // Batch 5A-1b (Finding 6): a mutable flag the MockMap constructor checks,
  // so a single test can exercise the constructor-throw fatal path without
  // a separate mock module per test.
  mapConstructorBehavior: { shouldThrow: false },
}));

vi.mock("maplibre-gl", () => {
  class MockMap {
    options: Record<string, unknown>;
    handlers: Record<string, Array<(e?: { error?: Error }) => void>> = {};
    // Batch 5A-1b (Finding 6): a real, detached <canvas> — genuinely an
    // EventTarget, so tests can dispatch a real "webglcontextlost" event on
    // it, exactly like the real DOM API the production code depends on.
    canvas: HTMLCanvasElement = document.createElement("canvas");
    remove = vi.fn();
    jumpTo = vi.fn();
    fitBounds = vi.fn();
    addControl = vi.fn();
    getCanvas = vi.fn(() => this.canvas);
    on = vi.fn((event: string, cb: (e?: { error?: Error }) => void) => {
      (this.handlers[event] ??= []).push(cb);
    });
    // Batch 5A-3 (Finding 4): removes exactly the given callback from that
    // event's handler list, mirroring the real `Map#off`'s contract — needed
    // so `teardown()`'s `map.off(...)` calls are real no-ops afterward, not
    // just untracked calls, letting tests assert a torn-down handler
    // reference genuinely can't fire through this mock's own dispatch path.
    off = vi.fn((event: string, cb: (e?: { error?: Error }) => void) => {
      this.handlers[event] = (this.handlers[event] ?? []).filter((h) => h !== cb);
    });
    constructor(options: Record<string, unknown>) {
      if (mapConstructorBehavior.shouldThrow) {
        throw new Error("mock WebGL initialization failure");
      }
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
    // Batch 5A-1a: the marker's own element is passed as the second argument
    // so focus can be restored to the exact marker that was clicked.
    expect(onSelectProperty).toHaveBeenCalledWith("prop-oak-812", oakMarker!.element);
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

describe("InvestorSearchMap — fatal vs. recoverable error handling (Batch 5A-1b, Finding 6)", () => {
  afterEach(() => {
    vi.useRealTimers();
    mapConstructorBehavior.shouldThrow = false;
  });

  it("shows the fatal fallback with no secret/API-key dependency when an error arrives before the map ever loaded, and cleans up immediately", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("tile source unreachable") }));
    });

    expect(screen.getByRole("alert")).toHaveTextContent("The map could not be loaded. Use Grid or List view to continue.");
    // No API key / env var reference anywhere in what was passed to the map.
    expect(String(map.options.style)).not.toMatch(/key=|token=|process\.env/i);
    expect(map.remove).toHaveBeenCalledTimes(1); // cleanup ran immediately, not just on unmount
  });

  it("a constructor failure is fatal, with no instance ever created to clean up", async () => {
    mapConstructorBehavior.shouldThrow = true;
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("The map could not be loaded.");
    expect(mapInstances).toHaveLength(0);
  });

  it("WebGL context loss is fatal immediately, even after a successful load", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];

    act(() => {
      map.canvas.dispatchEvent(new Event("webglcontextlost"));
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("The map could not be loaded.");
    expect(map.remove).toHaveBeenCalledTimes(1);
  });

  it("a 15-second initial-load timeout is fatal even with zero observed error events (no error-observed precondition)", async () => {
    vi.useFakeTimers();
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];

    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    expect(screen.getByRole("alert")).toHaveTextContent("The map could not be loaded. Use Grid or List view to continue.");
    expect(map.remove).toHaveBeenCalledTimes(1);
  });

  it("the 15-second timeout is also fatal when an error event was observed first, and cleanup is never called twice", async () => {
    vi.useFakeTimers();
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("style fetch failed") }));
    });
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    expect(screen.getByRole("alert")).toHaveTextContent("The map could not be loaded.");
    expect(map.remove).toHaveBeenCalledTimes(1); // idempotent cleanup — the error already made it fatal; the timeout must not double-clean
  });

  it("firing 'load' before the 15-second mark clears the timeout and never escalates to fatal", async () => {
    vi.useFakeTimers();
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];

    act(() => {
      map.handlers.load?.forEach((cb) => cb());
    });
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(map.remove).not.toHaveBeenCalled();
  });

  it("a tile/source/sprite/glyph error after a successful load is recoverable — the map stays rendered, mounted, and usable", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("tile fetch failed") }));
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(map.remove).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Investor Search results map")).toBeInTheDocument();
    expect(screen.getByText(/Having trouble loading some map details/)).toBeInTheDocument();
  });

  it("any number of post-load errors stays recoverable — never escalates, no threshold", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];

    act(() => {
      for (let i = 0; i < 10; i++) {
        map.handlers.error?.forEach((cb) => cb({ error: new Error(`tile fetch failed #${i}`) }));
      }
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(map.remove).not.toHaveBeenCalled();
  });

  it("firing 'idle' after a post-load error clears the recoverable note", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("tile fetch failed") }));
    });
    expect(screen.getByText(/Having trouble loading some map details/)).toBeInTheDocument();

    act(() => {
      map.handlers.idle?.forEach((cb) => cb());
    });
    expect(screen.queryByText(/Having trouble loading some map details/)).not.toBeInTheDocument();
  });

  it("a recoverable error never silently breaks subsequent marker updates (successful recovery)", async () => {
    const results = await allResults();
    const { rerender } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];
    expect(markerInstances.length).toBeGreaterThan(0);

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("tile fetch failed") }));
    });

    const narrowed = results.filter((r) => r.property.id === "prop-oak-812");
    rerender(<InvestorSearchMap results={narrowed} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    expect(markerInstances.filter((m) => !m.removed)).toHaveLength(1); // marker sync still functions after the recoverable error
  });

  it("removes the map container once a fatal failure's cleanup has run — it never sits alongside a still-mounted, torn-down instance", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("style fetch failed") }));
    });

    expect(screen.queryByLabelText("Investor Search results map")).not.toBeInTheDocument();
  });
});

/**
 * Batch 5A-3, Finding 4 (revised): the mount effect now uses a single
 * `inactive` lifecycle flag as the PRIMARY defense against a callback firing
 * after fatal cleanup or unmount — not `map.off()`/`removeEventListener()`
 * alone, since a callback can already be queued (about to run) before either
 * of those completes. These tests specifically simulate that "already
 * queued" scenario by capturing a raw handler reference and invoking it
 * directly, bypassing the mock's own `off()`-driven dispatch entirely — the
 * only thing that can still stop it is the `inactive` check inside the
 * handler itself.
 */
describe("InvestorSearchMap — inactive-flag lifecycle guard (Batch 5A-3, Finding 4)", () => {
  afterEach(() => {
    vi.useRealTimers();
    mapConstructorBehavior.shouldThrow = false;
  });

  it("a load/error/idle handler reference captured before a fatal transition is a no-op if invoked again afterward (simulates an already-queued callback)", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];
    // Captured BEFORE the fatal transition — exactly what an
    // already-in-flight callback would be holding onto.
    const capturedErrorHandlers = [...(map.handlers.error ?? [])];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("style fetch failed") }));
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(map.remove).toHaveBeenCalledTimes(1);

    // Invoke the raw captured reference directly — `map.off()` already ran
    // during teardown, but that only stops the MOCK's own dispatch loop;
    // this call bypasses it entirely, so only the `inactive` flag inside
    // the handler itself can still guard against it.
    act(() => {
      capturedErrorHandlers.forEach((cb) => cb({ error: new Error("late, already-queued error") }));
    });

    expect(map.remove).toHaveBeenCalledTimes(1); // still exactly once — no double cleanup
    expect(screen.getAllByRole("alert")).toHaveLength(1); // no additional setFailed-driven update
  });

  it("a load/error/idle handler reference captured before unmount is a no-op if invoked after unmount", async () => {
    const results = await allResults();
    const { unmount } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];
    const capturedErrorHandlers = [...(map.handlers.error ?? [])];

    unmount();
    expect(map.remove).toHaveBeenCalledTimes(1);

    expect(() => {
      capturedErrorHandlers.forEach((cb) => cb({ error: new Error("late, post-unmount error") }));
    }).not.toThrow();

    expect(map.remove).toHaveBeenCalledTimes(1); // still exactly once
  });

  it("two fatal-triggering signals arriving in immediate succession cause exactly one setFailed transition and exactly one map.remove() call", async () => {
    vi.useFakeTimers();
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];

    act(() => {
      // An "error" event and the 15-second style-load timeout, both firing
      // within the same tick — a queued timeout callback running right
      // after an error has already made the map inactive.
      map.handlers.error?.forEach((cb) => cb({ error: new Error("style fetch failed") }));
      vi.advanceTimersByTime(15_000);
    });

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(map.remove).toHaveBeenCalledTimes(1);
  });

  it("map.off is called for load/error/idle, and canvas.removeEventListener for webglcontextlost, during the fatal path itself (not only on unmount)", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    const map = mapInstances[0];
    const removeEventListenerSpy = vi.spyOn(map.canvas, "removeEventListener");

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("style fetch failed") }));
    });

    expect(map.off).toHaveBeenCalledWith("load", expect.any(Function));
    expect(map.off).toHaveBeenCalledWith("error", expect.any(Function));
    expect(map.off).toHaveBeenCalledWith("idle", expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith("webglcontextlost", expect.any(Function));

    removeEventListenerSpy.mockRestore();
  });

  it("a constructor failure immediately followed by unmount never throws and never attempts a state update on the unmounted component", async () => {
    mapConstructorBehavior.shouldThrow = true;
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const results = await allResults();
    const { unmount } = render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);

    // Unmounting synchronously, with no `await` in between, guarantees the
    // constructor-failure path's deferred `queueMicrotask` callback has not
    // run yet — exactly the race this fix must handle.
    expect(() => unmount()).not.toThrow();

    // Give the deferred microtask a turn now that the component is unmounted.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(mapInstances).toHaveLength(0); // constructor threw — no instance was ever created to clean up
    const stateUpdateWarnings = consoleErrorSpy.mock.calls.filter(
      ([msg]) => typeof msg === "string" && msg.includes("unmounted component"),
    );
    expect(stateUpdateWarnings).toHaveLength(0);

    consoleErrorSpy.mockRestore();
  });

  it("a recoverable post-load error never sets the inactive flag — the map stays interactive and clears normally on idle (regression)", async () => {
    const results = await allResults();
    render(<InvestorSearchMap results={results} selectedPropertyId={undefined} onSelectProperty={vi.fn()} />);
    fireMapLoad();
    const map = mapInstances[0];

    act(() => {
      map.handlers.error?.forEach((cb) => cb({ error: new Error("tile fetch failed") }));
    });
    expect(screen.getByText(/Having trouble loading some map details/)).toBeInTheDocument();
    expect(map.remove).not.toHaveBeenCalled(); // never torn down — recoverable errors never flip `inactive`

    act(() => {
      map.handlers.idle?.forEach((cb) => cb());
    });
    expect(screen.queryByText(/Having trouble loading some map details/)).not.toBeInTheDocument();
    expect(map.remove).not.toHaveBeenCalled();
  });
});
