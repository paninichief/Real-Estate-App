import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { OffMarketBanner } from "@/components/property-investor-analysis/off-market-banner";

describe("OffMarketBanner", () => {
  it("renders a status-role banner with the off-market disclosure text", () => {
    render(<OffMarketBanner />);

    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Off-market property");
    expect(banner).toHaveTextContent("not currently listed for sale");
  });

  it("never presents a purchase recommendation or asking-price claim inside the banner itself", () => {
    render(<OffMarketBanner />);
    const banner = screen.getByRole("status");
    expect(banner.textContent).not.toMatch(/asking price|recommend/i);
  });
});
