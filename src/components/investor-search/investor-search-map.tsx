"use client";

import { useEffect, useRef, useState } from "react";
// Verified MapLibre v5 approach (Milestone 4 Part 2 Batch 4B; confirmed
// working over v6 by manual real-browser testing). v5's documented import
// pattern is a default import, and its standard build self-configures its
// worker via an inline Blob — no explicit `setWorkerUrl()` call, unlike v6.
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { InvestorSearchResult } from "@/types/investor-search";
import { getMapCoordinates, hasMapCoordinates, MAP_LOCATION_DISCLOSURE } from "./map-coordinates";

export const OPENFREEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

/** [lng, lat] fallback center/zoom when no result has a mock coordinate — a broad Detroit-metro view. */
const FALLBACK_CENTER: [number, number] = [-83.0458, 42.3314];
const FALLBACK_ZOOM = 11;
const SINGLE_RESULT_ZOOM = 12.5;
const FIT_BOUNDS_PADDING = 56;
const FIT_BOUNDS_MAX_ZOOM = 14;

const MARKER_BASE_CLASSES =
  "flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-navy-900 shadow-md focus:outline-none focus:ring-2 focus:ring-gold-500 dark:bg-gold-500 dark:border-navy-950";
const MARKER_SELECTED_CLASSES =
  "flex h-8 w-8 items-center justify-center rounded-full border-2 border-gold-500 bg-navy-900 shadow-lg ring-2 ring-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500 dark:bg-navy-900 dark:border-gold-500";

function markerAccessibleLabel(result: InvestorSearchResult): string {
  const address = result.property.address.value;
  const place = address ? `${address.line1}, ${address.city}, ${address.state}` : "Property";
  return `${place} — approximate location — view details`;
}

export interface InvestorSearchMapProps {
  results: InvestorSearchResult[];
  selectedPropertyId: string | undefined;
  onSelectProperty: (propertyId: string) => void;
}

/**
 * Real Investor Search results map (Milestone 4 Part 2 Batch 4B) — Map and
 * Split views. Every marker represents a mock/demo property with an
 * approximate, non-geocoded location (see `map-coordinates.ts`). Marker
 * click and Quick View selection share the SAME `selectedPropertyId` /
 * `onSelectProperty` — this component never renders its own popup with
 * property details, it only ever opens the existing `QuickViewPanel` one
 * level up, so there is exactly one place Quick View content lives.
 */
export function InvestorSearchMap({ results, selectedPropertyId, onSelectProperty }: InvestorSearchMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  // Refs may only be written outside of render (react-hooks/refs) — kept
  // current via an effect instead of inline in the render body, same
  // pattern as `latestSearchStateRef` in investor-search-client.tsx.
  const onSelectPropertyRef = useRef(onSelectProperty);
  useEffect(() => {
    onSelectPropertyRef.current = onSelectProperty;
  });

  const [failed, setFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  const coordinateResults = results.filter(hasMapCoordinates);
  const missingCoordinateCount = results.length - coordinateResults.length;
  // Stable, order-independent key: identical for a re-sort of the same
  // properties (no camera reset wanted), different when the actual set of
  // mapped properties changes (a camera refit IS wanted).
  const coordinateIdsKey = coordinateResults
    .map((r) => r.property.id)
    .sort()
    .join(",");

  // Mount the map exactly once. Cleans up every marker and the map instance
  // itself on unmount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: OPENFREEMAP_STYLE_URL,
        center: FALLBACK_CENTER,
        zoom: FALLBACK_ZOOM,
        // attributionControl intentionally left at its default (enabled) —
        // required to keep MapLibre/OpenStreetMap attribution visible.
      });
    } catch {
      // Deferred, not called synchronously in the effect body — this
      // project's lint config flags direct setState calls there
      // (react-hooks/set-state-in-effect), same as the "error"/"load"
      // listeners below (their callbacks aren't synchronous effect-body
      // code either).
      queueMicrotask(() => setFailed(true));
      return;
    }

    mapRef.current = map;
    map.on("error", () => setFailed(true));
    map.on("load", () => setMapReady(true));
    // Basic zoom controls (no compass needed) — never a geolocate control,
    // this never requests the user's location or geolocation permission.
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const markers = markersRef.current;
    return () => {
      markers.forEach((marker) => marker.remove());
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Keeps markers in sync with whichever coordinate-bearing properties are
  // currently in the result set — adds/removes markers as search/filter
  // changes add or remove properties, without recreating markers that are
  // still present (e.g. across a pure re-sort).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const next = new Map(coordinateResults.map((r) => [r.property.id, r] as const));
    for (const [id, marker] of markersRef.current) {
      if (!next.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    for (const [id, result] of next) {
      if (markersRef.current.has(id)) continue;
      const coordinates = getMapCoordinates(result);
      if (!coordinates) continue;

      const el = document.createElement("button");
      el.type = "button";
      el.className = id === selectedPropertyId ? MARKER_SELECTED_CLASSES : MARKER_BASE_CLASSES;
      el.setAttribute("aria-label", markerAccessibleLabel(result));
      el.setAttribute("aria-pressed", id === selectedPropertyId ? "true" : "false");
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelectPropertyRef.current(id);
      });

      const marker = new maplibregl.Marker({ element: el }).setLngLat(coordinates).addTo(map);
      markersRef.current.set(id, marker);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed on the stable coordinateIdsKey (order-independent identity of the mapped set), not `coordinateResults`/`results` themselves (fresh arrays every render) or `selectedPropertyId` (handled by the separate effect below).
  }, [coordinateIdsKey, mapReady]);

  // Visually (and accessibly) distinguishes the selected marker — reapplied
  // whenever the selection changes OR markers are re-synced, without
  // recreating any marker element.
  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      const el = marker.getElement();
      const isSelected = id === selectedPropertyId;
      el.className = isSelected ? MARKER_SELECTED_CLASSES : MARKER_BASE_CLASSES;
      el.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });
  }, [selectedPropertyId, coordinateIdsKey]);

  // Fits the camera to the current coordinate-bearing result set. Keyed
  // only on `coordinateIdsKey` (which properties are mapped) and `mapReady`
  // — never on `selectedPropertyId`, so opening/closing Quick View or
  // clicking a marker never resets the camera, and never on a pure re-sort
  // of the same properties (same key). The user's own pan/zoom is likewise
  // left alone until the mapped result set actually changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const points = coordinateResults.map((r) => getMapCoordinates(r)).filter((p): p is [number, number] => p !== null);

    if (points.length === 0) {
      map.jumpTo({ center: FALLBACK_CENTER, zoom: FALLBACK_ZOOM });
    } else if (points.length === 1) {
      map.jumpTo({ center: points[0], zoom: SINGLE_RESULT_ZOOM });
    } else {
      const bounds = points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(points[0], points[0]));
      map.fitBounds(bounds, { padding: FIT_BOUNDS_PADDING, maxZoom: FIT_BOUNDS_MAX_ZOOM, duration: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed only on coordinateIdsKey/mapReady — see comment above.
  }, [coordinateIdsKey, mapReady]);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-ink-400">{MAP_LOCATION_DISCLOSURE}</p>

      {!mapReady && !failed && (
        <p role="status" className="text-sm text-ink-600 dark:text-ink-400">
          Loading map…
        </p>
      )}

      {failed && (
        <p role="alert" className="rounded-md border border-gold-500 bg-surface-muted px-4 py-3 text-sm text-navy-900 dark:text-white">
          The map could not be loaded.
        </p>
      )}

      {!failed && missingCoordinateCount > 0 && (
        <p role="status" className="text-xs text-ink-600 dark:text-ink-400">
          {missingCoordinateCount} of {results.length} {results.length === 1 ? "property doesn't" : "properties don't"} have
          map location data and {missingCoordinateCount === 1 ? "isn't" : "aren't"} shown on the map — switch to Grid or List to
          see every result.
        </p>
      )}

      <div
        ref={containerRef}
        aria-label="Investor Search results map"
        className="h-[520px] w-full rounded-md border border-border-subtle"
      />
    </div>
  );
}
