import { describe, expect, it } from "vitest";
import { summarizeFixedIncome, type FixedRow } from "./fixed-income";

const r = (
  p: Partial<FixedRow> & { symbol: string; value: number },
): FixedRow => ({
  name: p.symbol,
  type: "bond",
  accountName: "BM",
  ytm: null,
  duration: null,
  maturity: null,
  nextPayment: null,
  interest12m: 0,
  issuerType: null,
  law: null,
  ...p,
});

describe("summarizeFixedIncome", () => {
  const s = summarizeFixedIncome(
    [
      r({
        symbol: "AO29",
        value: 300,
        ytm: 0.18,
        duration: 2,
        maturity: "2029-10-31",
        interest12m: 30,
        issuerType: "Soberano",
        law: "Nacional",
      }),
      r({
        symbol: "AO29",
        value: 100,
        accountName: "Cocos",
        ytm: 0.18,
        duration: 2,
        maturity: "2029-10-31",
        interest12m: 10,
        issuerType: "Soberano",
        law: "Nacional",
      }),
      r({
        symbol: "PUA36",
        value: 100,
        ytm: 0.09,
        duration: 4,
        maturity: "2036-04-29",
        interest12m: 9,
        issuerType: "Provincial",
        law: "Extranjera",
      }),
      r({ symbol: "XXX", value: 100 }),
    ],
    "?",
  );

  it("merges accounts per ticker and ranks by value", () => {
    expect(s.total).toBe(600);
    expect(s.items.map((i) => i.symbol)).toEqual(["AO29", "PUA36", "XXX"]);
    expect(s.items[0].value).toBe(400);
    expect(s.items[0].accounts).toEqual(["BM", "Cocos"]);
    expect(s.items[0].share).toBeCloseTo(66.67, 1);
    expect(s.interest12m).toBe(49);
  });

  it("weights yield and duration by value, skipping rows without one", () => {
    expect(s.ytm).toBeCloseTo((400 * 0.18 + 100 * 0.09) / 500, 6);
    expect(s.duration).toBeCloseTo((400 * 2 + 100 * 4) / 500, 6);
  });

  it("splits by maturity year, issuer type and law with a bucket for missing data", () => {
    expect(s.byMaturityYear.map((b) => b.key)).toEqual(["2029", "2036", "?"]);
    expect(s.byIssuerType.find((b) => b.key === "Soberano")!.share).toBeCloseTo(
      66.67,
      1,
    );
    expect(s.byLaw.find((b) => b.key === "?")!.value).toBe(100);
  });
});
