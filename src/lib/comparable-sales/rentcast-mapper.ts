import type { PropertyType } from "@/types/property";
import type { ComparableSale } from "@/types/comparable-sale";

/**
 * This file maps a RentCast-shaped comparable-sales response into our
 * `ComparableSale` type. It is built and unit-tested against hard-coded
 * fixture JSON only (see rentcast-shaped-fixtures.ts).
 *
 * IT IS NOT ACTIVE. Nothing imports this module outside its own test file.
 * There is no HTTP client here, no `fetch`, no RentCast API key read, and no
 * route or provider wiring — see the "no network request" test for proof.
 * Activating a real RentCast comps call requires separate, explicit
 * approval (see IMPLEMENTATION_PLAN.md's Configuration A policy).
 */

/** Best-effort shape of one comparable-sale record from RentCast's AVM/comps response. Field presence is defensive (`?:` + `| null`) since this has never been exercised against a live response. */
export interface RentCastComparableRecord {
  id: string;
  formattedAddress?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  propertyType?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  squareFootage?: number | null;
  lotSize?: number | null;
  yearBuilt?: number | null;
  price?: number | null;
  /** RentCast's field for a sold/removed-listing date on a comp. */
  removedDate?: string | null;
  /** Miles from the subject property, as reported by RentCast. */
  distance?: number | null;
}

/** Only the RentCast propertyType values that map cleanly onto our supported launch types (mirrors property-data/rentcast-mapper.ts's own mapping table). */
const PROPERTY_TYPE_MAP: Record<string, PropertyType> = {
  "Single Family": "single_family",
  Condo: "condo",
  Townhouse: "townhouse",
};

function mapPropertyType(raw: string | null | undefined): PropertyType | null {
  if (!raw) return null;
  return PROPERTY_TYPE_MAP[raw] ?? null;
}

/**
 * Maps one RentCast-shaped comparable record. Returns `null` (skips the
 * record) rather than fabricating a value when a field this type requires
 * as non-nullable — property type, sale price, sale date, or distance — is
 * missing or unrecognized. Never called outside this module's own contract
 * test in Milestone 4.
 */
export function mapRentCastComparable(
  subjectPropertyId: string,
  record: RentCastComparableRecord,
): ComparableSale | null {
  const propertyType = mapPropertyType(record.propertyType);
  if (propertyType === null) return null;
  if (record.price === null || record.price === undefined) return null;
  if (!record.removedDate) return null;
  if (record.distance === null || record.distance === undefined) return null;

  const squareFootage = record.squareFootage ?? null;
  const pricePerSquareFoot =
    squareFootage !== null && squareFootage > 0 ? record.price / squareFootage : null;

  const formatted =
    record.formattedAddress ??
    [record.addressLine1, record.city, record.state, record.zipCode].filter(Boolean).join(", ");

  return {
    id: record.id,
    subjectPropertyId,
    origin: "source_reported",
    address: {
      line1: record.addressLine1 ?? "",
      line2: record.addressLine2 ?? undefined,
      city: record.city ?? "",
      state: record.state ?? "",
      zip: record.zipCode ?? "",
      formatted,
    },
    salePrice: record.price,
    saleDate: record.removedDate,
    pricePerSquareFoot,
    distanceMiles: record.distance,
    propertyType,
    bedrooms: record.bedrooms ?? null,
    bathrooms: record.bathrooms ?? null,
    squareFootage,
    lotSizeSqft: record.lotSize ?? null,
    yearBuilt: record.yearBuilt ?? null,
    // RentCast's comps response has no equivalent of these — a real
    // provider integration would need to source them separately, if ever.
    condition: null,
    renovated: null,
    units: null,
    neighborhoodSimilarity: "unknown",
    selectionReasons: [],
  };
}

/** Maps a full RentCast-shaped comps array, silently dropping any record `mapRentCastComparable` can't honestly map. */
export function mapRentCastComparables(
  subjectPropertyId: string,
  records: RentCastComparableRecord[],
): ComparableSale[] {
  return records
    .map((record) => mapRentCastComparable(subjectPropertyId, record))
    .filter((comp): comp is ComparableSale => comp !== null);
}
