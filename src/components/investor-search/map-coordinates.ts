import type { InvestorSearchResult } from "@/types/investor-search";

/**
 * Milestone 4 Part 2 Batch 4B. Deliberately has no `maplibre-gl` import (and
 * no "use client") — `ResultCard` needs this same honest missing-coordinate
 * check for its own notice, and must never accidentally pull the map
 * library into a context that doesn't otherwise need it.
 */

/** [lng, lat] — MapLibre's coordinate order — or null when this property has no mock coordinates (see fixtures.ts's disclosure comment for which ones and why). */
export function getMapCoordinates(result: InvestorSearchResult): [number, number] | null {
  const address = result.property.address.value;
  if (address?.latitude == null || address?.longitude == null) return null;
  return [address.longitude, address.latitude];
}

export function hasMapCoordinates(result: InvestorSearchResult): boolean {
  return getMapCoordinates(result) !== null;
}

export const MAP_LOCATION_DISCLOSURE =
  "Map locations are approximate mock/demo locations and do not represent exact property addresses.";
