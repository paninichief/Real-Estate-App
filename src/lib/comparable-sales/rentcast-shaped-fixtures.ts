import type { RentCastComparableRecord } from "./rentcast-mapper";

/**
 * Hard-coded, fabricated JSON shaped like a RentCast comps response. Used
 * only by rentcast-mapper.test.ts. Not a real API response, not fetched from
 * anywhere, and not read at runtime by any active code path.
 */
export const RENTCAST_SHAPED_COMPARABLE_FIXTURES: RentCastComparableRecord[] = [
  {
    id: "rc-comp-001",
    formattedAddress: "912 Fictional Lane, Detroit, MI 48214",
    addressLine1: "912 Fictional Lane",
    city: "Detroit",
    state: "MI",
    zipCode: "48214",
    propertyType: "Single Family",
    bedrooms: 3,
    bathrooms: 1.5,
    squareFootage: 1460,
    lotSize: 5200,
    yearBuilt: 1949,
    price: 187500,
    removedDate: "2026-04-11",
    distance: 0.3,
  },
  {
    id: "rc-comp-002",
    formattedAddress: "5 Placeholder Court, Detroit, MI 48214",
    addressLine1: "5 Placeholder Court",
    city: "Detroit",
    state: "MI",
    zipCode: "48214",
    propertyType: "Single Family",
    bedrooms: 3,
    bathrooms: 2,
    squareFootage: 1500,
    lotSize: 5400,
    yearBuilt: 1952,
    price: 193000,
    removedDate: "2026-03-22",
    distance: 0.6,
  },
  // Deliberately missing a required field (removedDate) to exercise the
  // mapper's "skip rather than fabricate" behavior.
  {
    id: "rc-comp-003-incomplete",
    formattedAddress: "1 Nowhere Terrace, Detroit, MI 48214",
    propertyType: "Single Family",
    price: 175000,
    distance: 0.9,
  },
  // Deliberately an unmapped/unrecognized property type.
  {
    id: "rc-comp-004-unmapped-type",
    formattedAddress: "77 Sample Boulevard, Detroit, MI 48214",
    propertyType: "Manufactured",
    price: 60000,
    removedDate: "2026-02-01",
    distance: 1.1,
  },
];
