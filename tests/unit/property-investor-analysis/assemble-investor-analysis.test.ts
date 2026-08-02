import { describe, it, expect, vi, afterEach } from "vitest";
import { assembleInvestorAnalysis } from "@/lib/property-investor-analysis/assemble-investor-analysis";
import { getMockPropertyDataProvider } from "@/lib/property-data";
import * as investmentProfileFixtures from "@/lib/investment-profile/fixtures";
import { getMockInvestmentProfile } from "@/lib/investment-profile/fixtures";
import { toFinancialEngineInputs } from "@/lib/investor-analysis/to-financial-engine-inputs";
import { searchInvestorProperties } from "@/lib/investor-search/assemble";

const ASOF = new Date("2026-07-29T00:00:00.000Z");

describe("assembleInvestorAnalysis — ready", () => {
  it.each(["prop-maple-514", "prop-cedar-340", "prop-oak-812"])(
    "assembles property, profile, financialInputs, financials, comps, and scoreReport for %s",
    async (propertyId) => {
      const result = await assembleInvestorAnalysis(propertyId, { asOfDate: ASOF });

      expect(result.status).toBe("ready");
      if (result.status !== "ready") throw new Error("expected ready");

      expect(result.assembly.property.id).toBe(propertyId);
      expect(result.assembly.profile.propertyId).toBe(propertyId);
      expect(result.assembly.financials).toBeDefined();
      expect(result.assembly.comps.subjectPropertyId).toBe(propertyId);
      expect(result.assembly.scoreReport.propertyId).toBe(propertyId);
    },
  );

  it("financialInputs.inputs and financialInputs.provenance exactly match a direct call to toFinancialEngineInputs for the same property/profile", async () => {
    const propertyId = "prop-maple-514";
    const result = await assembleInvestorAnalysis(propertyId, { asOfDate: ASOF });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("expected ready");

    const property = await getMockPropertyDataProvider().getById(propertyId);
    const profile = getMockInvestmentProfile(propertyId);
    if (!property || !profile) throw new Error("test fixture missing");

    const directMapping = toFinancialEngineInputs(property, profile);

    expect(result.assembly.financialInputs.inputs).toEqual(directMapping.inputs);
    expect(result.assembly.financialInputs.provenance).toEqual(directMapping.provenance);
  });

  it("for the same property and asOfDate, financials, comps, and scoreReport agree with the existing Investor Search assembly", async () => {
    const propertyId = "prop-oak-812";
    const result = await assembleInvestorAnalysis(propertyId, { asOfDate: ASOF });
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("expected ready");

    const searchResponse = await searchInvestorProperties({ asOfDate: ASOF });
    const searchResult = searchResponse.results.find((r) => r.property.id === propertyId);
    if (!searchResult) throw new Error("search assembly did not include the test property");

    expect(result.assembly.financials).toEqual(searchResult.financials);
    expect(result.assembly.comps).toEqual(searchResult.comps);
    expect(result.assembly.scoreReport).toEqual(searchResult.scoreReport);
  });
});

describe("assembleInvestorAnalysis — property_not_found", () => {
  it("returns property_not_found for an unknown property id", async () => {
    const result = await assembleInvestorAnalysis("prop-does-not-exist", { asOfDate: ASOF });
    expect(result).toEqual({ status: "property_not_found" });
  });
});

describe("assembleInvestorAnalysis — analysis_unavailable", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns analysis_unavailable, with the real property attached, when an existing property has no investment profile", async () => {
    const propertyId = "prop-maple-514";
    const spy = vi.spyOn(investmentProfileFixtures, "getMockInvestmentProfile").mockReturnValue(null);

    const result = await assembleInvestorAnalysis(propertyId, { asOfDate: ASOF });

    expect(result.status).toBe("analysis_unavailable");
    if (result.status !== "analysis_unavailable") throw new Error("expected analysis_unavailable");
    expect(result.property.id).toBe(propertyId);
    // No fabricated/default profile is ever created — the discriminated
    // result for this status carries no `assembly`/`profile` field at all,
    // so there is nothing downstream that could accidentally render one.
    expect("assembly" in result).toBe(false);
    expect("profile" in result).toBe(false);

    spy.mockRestore();
  });
});
