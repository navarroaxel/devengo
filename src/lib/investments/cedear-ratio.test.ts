import { describe, expect, it } from "vitest";
import { equivalentShares, parseCedearRatios } from "./cedear-ratio";

const sample = `
   Apple Inc.                                  AAPL       NASDAQ         20:1
   Ambev S.A.                                  ABEV       NASDAQ          1:3
   SPDR S&P 500                                 SPY       NYSE Arca       60:1
   Footer text with no ratio
`;

describe("parseCedearRatios", () => {
  it("reads code and ratio, including inverse ratios", () => {
    const r = parseCedearRatios(sample);
    expect(r.get("AAPL")).toBe(20);
    expect(r.get("SPY")).toBe(60);
    expect(r.get("ABEV")).toBeCloseTo(1 / 3);
    expect(r.size).toBe(3);
  });
  it("converts a position to underlying shares", () => {
    expect(equivalentShares(283, 60)).toBeCloseTo(4.7167, 3);
  });
});
