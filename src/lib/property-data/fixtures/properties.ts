import type { Address, ListingStatus, OccupancyStatus, PropertyType, SourceValue } from "@/types/property";

/**
 * Deterministic development/test property data. Every address here is a
 * fabricated sample for Milestone 2 development — not a real listing or
 * real RentCast/Realtor/Zillow/Redfin response.
 */
export interface RawPropertyFixture {
  id: string;
  /** Lowercase strings a normalized query is matched against. */
  searchAliases: string[];
  address: SourceValue<Address>[];
  propertyType: SourceValue<PropertyType>[];
  bedrooms: SourceValue<number>[];
  bathrooms: SourceValue<number>[];
  squareFootage: SourceValue<number>[];
  lotSizeSqft: SourceValue<number>[];
  yearBuilt: SourceValue<number>[];
  price: SourceValue<number>[];
  listingStatus: SourceValue<ListingStatus>[];
  /**
   * Milestone 4 Part 2 Batch 1A (section C): an honest, explicitly-labeled
   * MOCK occupancy fact for a limited subset of properties — never a live,
   * verified status. Empty for most fixtures (occupancy stays genuinely
   * unavailable, exactly like any other unreported fact); populated for a
   * few, deliberately including at least two "occupied" and at least one
   * "vacant" so investor-search occupancy filtering has real data to prove
   * itself against. Never used to imply Section 8 status of any kind.
   */
  occupancyStatus: SourceValue<OccupancyStatus>[];
}

const MAPLE_ADDRESS: Address = {
  line1: "514 Maple Street",
  city: "Detroit",
  state: "MI",
  zip: "48214",
  formatted: "514 Maple Street, Detroit, MI 48214",
  // Approximate ZIP-area mock coordinates (Milestone 4 Part 2 Batch 4B) —
  // not derived from this fabricated street address. See the file-level
  // note near PROPERTY_FIXTURES for the full disclosure.
  latitude: 42.36,
  longitude: -82.988,
};

/**
 * Demonstrates both conflict-resolution rules from spec section 10.2 at
 * once: bedrooms resolves by majority (Realtor/Zillow agree over Redfin),
 * square footage resolves by priority fallback (all three disagree).
 */
const MAPLE_STREET_FIXTURE: RawPropertyFixture = {
  id: "prop-maple-514",
  searchAliases: [
    "514 maple street, detroit, mi 48214",
    "514 maple street detroit mi",
    "514 maple st detroit",
  ],
  address: [
    { source: "realtor", value: MAPLE_ADDRESS, retrievedAt: "2026-06-01T09:00:00.000Z" },
    { source: "zillow", value: MAPLE_ADDRESS, retrievedAt: "2026-06-02T09:00:00.000Z" },
    { source: "redfin", value: MAPLE_ADDRESS, retrievedAt: "2026-06-03T09:00:00.000Z" },
  ],
  propertyType: [
    { source: "realtor", value: "single_family", retrievedAt: "2026-06-01T09:00:00.000Z" },
    { source: "zillow", value: "single_family", retrievedAt: "2026-06-02T09:00:00.000Z" },
    { source: "redfin", value: "single_family", retrievedAt: "2026-06-03T09:00:00.000Z" },
  ],
  bedrooms: [
    { source: "realtor", value: 3, retrievedAt: "2026-06-01T09:00:00.000Z" },
    { source: "zillow", value: 3, retrievedAt: "2026-06-02T09:00:00.000Z" },
    { source: "redfin", value: 4, retrievedAt: "2026-06-03T09:00:00.000Z" },
  ],
  bathrooms: [
    { source: "realtor", value: 1.5, retrievedAt: "2026-06-01T09:00:00.000Z" },
    { source: "zillow", value: 1.5, retrievedAt: "2026-06-02T09:00:00.000Z" },
    { source: "redfin", value: 1.5, retrievedAt: "2026-06-03T09:00:00.000Z" },
  ],
  squareFootage: [
    { source: "realtor", value: 1450, retrievedAt: "2026-06-01T09:00:00.000Z" },
    { source: "zillow", value: 1620, retrievedAt: "2026-06-02T09:00:00.000Z" },
    { source: "redfin", value: 1300, retrievedAt: "2026-06-03T09:00:00.000Z" },
  ],
  lotSizeSqft: [],
  yearBuilt: [
    { source: "zillow", value: 1948, retrievedAt: "2026-06-02T09:00:00.000Z", status: "estimated" },
  ],
  price: [{ source: "realtor", value: 189000, retrievedAt: "2026-06-01T09:00:00.000Z" }],
  listingStatus: [
    { source: "realtor", value: "active", retrievedAt: "2026-06-01T09:00:00.000Z" },
    { source: "zillow", value: "active", retrievedAt: "2026-06-02T09:00:00.000Z" },
    { source: "redfin", value: "active", retrievedAt: "2026-06-03T09:00:00.000Z" },
  ],
  // Mock occupancy fact (Batch 1A section C) — tenant-occupied.
  occupancyStatus: [{ source: "mock", value: "occupied", retrievedAt: "2026-06-01T09:00:00.000Z" }],
};

const OAK_ADDRESS: Address = {
  line1: "812 Oak Avenue",
  city: "Detroit",
  state: "MI",
  zip: "48207",
  formatted: "812 Oak Avenue, Detroit, MI 48207",
  // Approximate ZIP-area mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 42.372,
  longitude: -83.046,
};

/** Off-market, single-source, with intentionally missing fields. */
const OAK_AVENUE_FIXTURE: RawPropertyFixture = {
  id: "prop-oak-812",
  searchAliases: ["812 oak avenue, detroit, mi 48207", "812 oak ave detroit"],
  address: [{ source: "mock", value: OAK_ADDRESS, retrievedAt: "2026-05-20T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "duplex", retrievedAt: "2026-05-20T09:00:00.000Z" }],
  bedrooms: [{ source: "mock", value: 4, retrievedAt: "2026-05-20T09:00:00.000Z" }],
  bathrooms: [{ source: "mock", value: 2, retrievedAt: "2026-05-20T09:00:00.000Z" }],
  squareFootage: [{ source: "mock", value: 2100, retrievedAt: "2026-05-20T09:00:00.000Z" }],
  lotSizeSqft: [],
  yearBuilt: [],
  price: [
    { source: "mock", value: 96000, retrievedAt: "2026-05-20T09:00:00.000Z", status: "estimated" },
  ],
  listingStatus: [{ source: "mock", value: "off_market", retrievedAt: "2026-05-20T09:00:00.000Z" }],
  occupancyStatus: [], // occupancy unavailable — no source reports it
};

const BIRCH_ADDRESS: Address = {
  line1: "215 Birch Lane",
  city: "Ann Arbor",
  state: "MI",
  zip: "48104",
  formatted: "215 Birch Lane, Ann Arbor, MI 48104",
  // Approximate city-level mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 42.2808,
  longitude: -83.743,
};

/** Nationwide (non-Detroit) coverage, active, and zero photos. */
const BIRCH_LANE_FIXTURE: RawPropertyFixture = {
  id: "prop-birch-215",
  searchAliases: ["215 birch lane, ann arbor, mi 48104", "215 birch ln ann arbor"],
  address: [{ source: "mock", value: BIRCH_ADDRESS, retrievedAt: "2026-07-01T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "condo", retrievedAt: "2026-07-01T09:00:00.000Z" }],
  bedrooms: [{ source: "mock", value: 2, retrievedAt: "2026-07-01T09:00:00.000Z" }],
  bathrooms: [{ source: "mock", value: 2, retrievedAt: "2026-07-01T09:00:00.000Z" }],
  squareFootage: [{ source: "mock", value: 980, retrievedAt: "2026-07-01T09:00:00.000Z" }],
  lotSizeSqft: [{ source: "mock", value: 0, retrievedAt: "2026-07-01T09:00:00.000Z" }],
  yearBuilt: [{ source: "mock", value: 2005, retrievedAt: "2026-07-01T09:00:00.000Z" }],
  price: [{ source: "mock", value: 154000, retrievedAt: "2026-07-01T09:00:00.000Z" }],
  listingStatus: [{ source: "mock", value: "active", retrievedAt: "2026-07-01T09:00:00.000Z" }],
  occupancyStatus: [], // occupancy unavailable — no source reports it
};

const ELM_IL_ADDRESS: Address = {
  line1: "22 Elm Court",
  city: "Springfield",
  state: "IL",
  zip: "62704",
  formatted: "22 Elm Court, Springfield, IL 62704",
  // Approximate ZIP-area mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 39.79,
  longitude: -89.69,
};

/** Same street name/number as ELM_COURT_MO — exercises multiple-matches. */
const ELM_COURT_IL_FIXTURE: RawPropertyFixture = {
  id: "prop-elm-il",
  searchAliases: ["22 elm court", "22 elm court, springfield, il 62704"],
  address: [{ source: "mock", value: ELM_IL_ADDRESS, retrievedAt: "2026-06-15T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "single_family", retrievedAt: "2026-06-15T09:00:00.000Z" }],
  bedrooms: [{ source: "mock", value: 3, retrievedAt: "2026-06-15T09:00:00.000Z" }],
  bathrooms: [{ source: "mock", value: 2, retrievedAt: "2026-06-15T09:00:00.000Z" }],
  squareFootage: [{ source: "mock", value: 1500, retrievedAt: "2026-06-15T09:00:00.000Z" }],
  lotSizeSqft: [{ source: "mock", value: 6000, retrievedAt: "2026-06-15T09:00:00.000Z" }],
  yearBuilt: [{ source: "mock", value: 1962, retrievedAt: "2026-06-15T09:00:00.000Z" }],
  price: [{ source: "mock", value: 175000, retrievedAt: "2026-06-15T09:00:00.000Z" }],
  listingStatus: [{ source: "mock", value: "active", retrievedAt: "2026-06-15T09:00:00.000Z" }],
  occupancyStatus: [], // occupancy unavailable — no source reports it
};

const ELM_MO_ADDRESS: Address = {
  line1: "22 Elm Court",
  city: "Springfield",
  state: "MO",
  zip: "65801",
  formatted: "22 Elm Court, Springfield, MO 65801",
  // Approximate city-level mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 37.209,
  longitude: -93.292,
};

const ELM_COURT_MO_FIXTURE: RawPropertyFixture = {
  id: "prop-elm-mo",
  searchAliases: ["22 elm court", "22 elm court, springfield, mo 65801"],
  address: [{ source: "mock", value: ELM_MO_ADDRESS, retrievedAt: "2026-06-10T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "townhouse", retrievedAt: "2026-06-10T09:00:00.000Z" }],
  bedrooms: [{ source: "mock", value: 3, retrievedAt: "2026-06-10T09:00:00.000Z" }],
  bathrooms: [{ source: "mock", value: 1.5, retrievedAt: "2026-06-10T09:00:00.000Z" }],
  squareFootage: [{ source: "mock", value: 1350, retrievedAt: "2026-06-10T09:00:00.000Z" }],
  lotSizeSqft: [],
  yearBuilt: [{ source: "mock", value: 1998, retrievedAt: "2026-06-10T09:00:00.000Z" }],
  price: [{ source: "mock", value: 149500, retrievedAt: "2026-06-10T09:00:00.000Z" }],
  listingStatus: [{ source: "mock", value: "active", retrievedAt: "2026-06-10T09:00:00.000Z" }],
  occupancyStatus: [], // occupancy unavailable — no source reports it
};

const POPLAR_ADDRESS: Address = {
  line1: "77 Poplar Row",
  city: "Detroit",
  state: "MI",
  zip: "48213",
  formatted: "77 Poplar Row, Detroit, MI 48213",
  // Approximate ZIP-area mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 42.408,
  longitude: -82.966,
};

/** Multi-unit (Milestone 4): fourplex, active, Detroit. */
const POPLAR_ROW_FIXTURE: RawPropertyFixture = {
  id: "prop-poplar-77",
  searchAliases: ["77 poplar row, detroit, mi 48213", "77 poplar row detroit"],
  address: [{ source: "mock", value: POPLAR_ADDRESS, retrievedAt: "2026-07-05T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "fourplex", retrievedAt: "2026-07-05T09:00:00.000Z" }],
  bedrooms: [{ source: "mock", value: 8, retrievedAt: "2026-07-05T09:00:00.000Z" }],
  bathrooms: [{ source: "mock", value: 4, retrievedAt: "2026-07-05T09:00:00.000Z" }],
  squareFootage: [{ source: "mock", value: 3600, retrievedAt: "2026-07-05T09:00:00.000Z" }],
  lotSizeSqft: [{ source: "mock", value: 5200, retrievedAt: "2026-07-05T09:00:00.000Z" }],
  yearBuilt: [{ source: "mock", value: 1925, retrievedAt: "2026-07-05T09:00:00.000Z" }],
  price: [{ source: "mock", value: 210000, retrievedAt: "2026-07-05T09:00:00.000Z" }],
  listingStatus: [{ source: "mock", value: "active", retrievedAt: "2026-07-05T09:00:00.000Z" }],
  occupancyStatus: [], // occupancy unavailable — no source reports it
};

const CEDAR_ADDRESS: Address = {
  line1: "340 Cedar Row",
  city: "Detroit",
  state: "MI",
  zip: "48211",
  formatted: "340 Cedar Row, Detroit, MI 48211",
  // Deliberately left without latitude/longitude (Milestone 4 Part 2 Batch
  // 4B) — this is the fixture missing-coordinate map/UI handling is proven
  // against, extending its existing role as the sparse-data fixture.
};

/**
 * Deliberately sparse fixture (Milestone 4): off-market triplex with no
 * reported bedrooms, bathrooms, or square footage from any source. Exists so
 * fixture/engine tests can prove the honest "insufficient data" path — a
 * rent or valuation estimate must never be invented when even the property's
 * own unit size/count is unknown.
 */
const CEDAR_ROW_FIXTURE: RawPropertyFixture = {
  id: "prop-cedar-340",
  searchAliases: ["340 cedar row, detroit, mi 48211", "340 cedar row detroit"],
  address: [{ source: "mock", value: CEDAR_ADDRESS, retrievedAt: "2026-05-10T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "triplex", retrievedAt: "2026-05-10T09:00:00.000Z" }],
  bedrooms: [],
  bathrooms: [],
  squareFootage: [],
  lotSizeSqft: [],
  yearBuilt: [],
  price: [
    { source: "mock", value: 118000, retrievedAt: "2026-05-10T09:00:00.000Z", status: "estimated" },
  ],
  listingStatus: [{ source: "mock", value: "off_market", retrievedAt: "2026-05-10T09:00:00.000Z" }],
  // Deliberately left unavailable — this fixture stays the "sparse property" for missing-data testing.
  occupancyStatus: [],
};

const WILLOW_ADDRESS: Address = {
  line1: "1206 Willow Bend",
  city: "Grand Rapids",
  state: "MI",
  zip: "49503",
  formatted: "1206 Willow Bend, Grand Rapids, MI 49503",
  // Approximate ZIP-area mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 42.9634,
  longitude: -85.656,
};

/** Nationwide (non-Detroit) coverage, active, single-family, full facts. */
const WILLOW_BEND_FIXTURE: RawPropertyFixture = {
  id: "prop-willow-1206",
  searchAliases: ["1206 willow bend, grand rapids, mi 49503", "1206 willow bend grand rapids"],
  address: [{ source: "mock", value: WILLOW_ADDRESS, retrievedAt: "2026-07-10T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "single_family", retrievedAt: "2026-07-10T09:00:00.000Z" }],
  bedrooms: [{ source: "mock", value: 3, retrievedAt: "2026-07-10T09:00:00.000Z" }],
  bathrooms: [{ source: "mock", value: 2, retrievedAt: "2026-07-10T09:00:00.000Z" }],
  squareFootage: [{ source: "mock", value: 1680, retrievedAt: "2026-07-10T09:00:00.000Z" }],
  lotSizeSqft: [{ source: "mock", value: 7200, retrievedAt: "2026-07-10T09:00:00.000Z" }],
  yearBuilt: [{ source: "mock", value: 1985, retrievedAt: "2026-07-10T09:00:00.000Z" }],
  price: [{ source: "mock", value: 215000, retrievedAt: "2026-07-10T09:00:00.000Z" }],
  listingStatus: [{ source: "mock", value: "active", retrievedAt: "2026-07-10T09:00:00.000Z" }],
  // Mock occupancy fact (Batch 1A section C) — tenant-occupied.
  occupancyStatus: [{ source: "mock", value: "occupied", retrievedAt: "2026-07-10T09:00:00.000Z" }],
};

const MAGNOLIA_ADDRESS: Address = {
  line1: "9 Magnolia Court",
  city: "Chicago",
  state: "IL",
  zip: "60620",
  formatted: "9 Magnolia Court, Chicago, IL 60620",
  // Approximate ZIP-area mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 41.74,
  longitude: -87.658,
};

/** Off-market condo with mostly-estimated (not reported) facts. */
const MAGNOLIA_COURT_FIXTURE: RawPropertyFixture = {
  id: "prop-magnolia-9",
  searchAliases: ["9 magnolia court, chicago, il 60620", "9 magnolia court chicago"],
  address: [{ source: "mock", value: MAGNOLIA_ADDRESS, retrievedAt: "2026-06-20T09:00:00.000Z" }],
  propertyType: [{ source: "mock", value: "condo", retrievedAt: "2026-06-20T09:00:00.000Z" }],
  bedrooms: [{ source: "mock", value: 1, retrievedAt: "2026-06-20T09:00:00.000Z" }],
  bathrooms: [{ source: "mock", value: 1, retrievedAt: "2026-06-20T09:00:00.000Z" }],
  squareFootage: [{ source: "mock", value: 720, retrievedAt: "2026-06-20T09:00:00.000Z" }],
  lotSizeSqft: [],
  yearBuilt: [
    { source: "mock", value: 1978, retrievedAt: "2026-06-20T09:00:00.000Z", status: "estimated" },
  ],
  price: [
    { source: "mock", value: 89000, retrievedAt: "2026-06-20T09:00:00.000Z", status: "estimated" },
  ],
  listingStatus: [{ source: "mock", value: "off_market", retrievedAt: "2026-06-20T09:00:00.000Z" }],
  // Mock occupancy fact (Batch 1A section C) — vacant (off-market, owner relocated).
  occupancyStatus: [{ source: "mock", value: "vacant", retrievedAt: "2026-06-20T09:00:00.000Z" }],
};

const SPRUCE_ADDRESS: Address = {
  line1: "455 Spruce Street",
  city: "Detroit",
  state: "MI",
  zip: "48228",
  formatted: "455 Spruce Street, Detroit, MI 48228",
  // Approximate ZIP-area mock coordinates — see PROPERTY_FIXTURES note below.
  latitude: 42.362,
  longitude: -83.208,
};

/** Active, Detroit, two-source agreement (majority rule) on every fact. */
const SPRUCE_STREET_FIXTURE: RawPropertyFixture = {
  id: "prop-spruce-455",
  searchAliases: ["455 spruce street, detroit, mi 48228", "455 spruce st detroit"],
  address: [
    { source: "realtor", value: SPRUCE_ADDRESS, retrievedAt: "2026-07-12T09:00:00.000Z" },
    { source: "zillow", value: SPRUCE_ADDRESS, retrievedAt: "2026-07-13T09:00:00.000Z" },
  ],
  propertyType: [
    { source: "realtor", value: "single_family", retrievedAt: "2026-07-12T09:00:00.000Z" },
    { source: "zillow", value: "single_family", retrievedAt: "2026-07-13T09:00:00.000Z" },
  ],
  bedrooms: [
    { source: "realtor", value: 3, retrievedAt: "2026-07-12T09:00:00.000Z" },
    { source: "zillow", value: 3, retrievedAt: "2026-07-13T09:00:00.000Z" },
  ],
  bathrooms: [
    { source: "realtor", value: 1, retrievedAt: "2026-07-12T09:00:00.000Z" },
    { source: "zillow", value: 1, retrievedAt: "2026-07-13T09:00:00.000Z" },
  ],
  squareFootage: [
    { source: "realtor", value: 1120, retrievedAt: "2026-07-12T09:00:00.000Z" },
    { source: "zillow", value: 1120, retrievedAt: "2026-07-13T09:00:00.000Z" },
  ],
  lotSizeSqft: [{ source: "mock", value: 4500, retrievedAt: "2026-07-12T09:00:00.000Z" }],
  yearBuilt: [{ source: "mock", value: 1951, retrievedAt: "2026-07-12T09:00:00.000Z" }],
  price: [
    { source: "realtor", value: 142000, retrievedAt: "2026-07-12T09:00:00.000Z" },
    { source: "zillow", value: 142000, retrievedAt: "2026-07-13T09:00:00.000Z" },
  ],
  listingStatus: [
    { source: "realtor", value: "active", retrievedAt: "2026-07-12T09:00:00.000Z" },
    { source: "zillow", value: "active", retrievedAt: "2026-07-13T09:00:00.000Z" },
  ],
  occupancyStatus: [], // occupancy unavailable — no source reports it
};

/**
 * Coordinate disclosure (Milestone 4 Part 2 Batch 4B): 9 of these 10
 * addresses carry `latitude`/`longitude` — approximate, hand-picked
 * city-level or ZIP-area mock points, never geocoded and never claimed to
 * match the fabricated street address itself. `CEDAR_ADDRESS` (340 Cedar
 * Row) intentionally has none, so missing-coordinate handling in the UI has
 * real fixture data to prove itself against. Any user-facing text about
 * these points must describe them only as approximate city-level/ZIP-area
 * mock locations — never a specific neighborhood name.
 */
export const PROPERTY_FIXTURES: RawPropertyFixture[] = [
  MAPLE_STREET_FIXTURE,
  OAK_AVENUE_FIXTURE,
  BIRCH_LANE_FIXTURE,
  ELM_COURT_IL_FIXTURE,
  ELM_COURT_MO_FIXTURE,
  POPLAR_ROW_FIXTURE,
  CEDAR_ROW_FIXTURE,
  WILLOW_BEND_FIXTURE,
  MAGNOLIA_COURT_FIXTURE,
  SPRUCE_STREET_FIXTURE,
];
