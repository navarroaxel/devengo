import { describe, expect, it } from "vitest";
import { cashAmount } from "./amount";
import { computePosition, marketValue, type PositionTxn } from "./positions";

const tx = (o: Partial<PositionTxn>): PositionTxn => ({
  date: "2026-01-01",
  type: "buy",
  quantity: null,
  price: null,
  fees: "0",
  amount: "0",
  ...o,
});

describe("computePosition", () => {
  it("averages cost across buys, fees included", () => {
    const p = computePosition(
      [
        tx({ quantity: "10", price: "100", fees: "5" }),
        tx({ date: "2026-01-02", quantity: "10", price: "120" }),
      ],
      1,
    );
    expect(p.quantity.toString()).toBe("20");
    expect(p.costBasis.toString()).toBe("2205");
    expect(p.avgCost.toString()).toBe("110.25");
  });

  it("realizes P&L on sells at average cost", () => {
    const p = computePosition(
      [
        tx({ quantity: "10", price: "100" }),
        tx({
          date: "2026-02-01",
          type: "sell",
          quantity: "4",
          price: "150",
          fees: "2",
        }),
      ],
      1,
    );
    expect(p.quantity.toString()).toBe("6");
    expect(p.costBasis.toString()).toBe("600");
    expect(p.realizedPnl.toString()).toBe("198"); // 598 proceeds - 400 cost
  });

  it("handles bonds quoted per 100 nominal", () => {
    // 1000 nominal at 65.5 per 100 = 655
    const p = computePosition([tx({ quantity: "1000", price: "65.5" })], 100);
    expect(p.costBasis.toString()).toBe("655");
    expect(p.avgCost.toString()).toBe("65.5");
    expect(marketValue(p.quantity, "70", 100).toString()).toBe("700");
  });

  it("sums income and flags overselling", () => {
    const p = computePosition(
      [
        tx({ type: "coupon", amount: "30" }),
        tx({ type: "dividend", amount: "20" }),
        tx({ date: "2026-03-01", type: "sell", quantity: "1", price: "10" }),
      ],
      1,
    );
    expect(p.income.toString()).toBe("50");
    expect(p.oversold).toBe(true);
    expect(p.quantity.toString()).toBe("0");
  });

  it("orders by date regardless of input order", () => {
    const p = computePosition(
      [
        tx({ date: "2026-02-01", type: "sell", quantity: "5", price: "20" }),
        tx({ quantity: "5", price: "10" }),
      ],
      1,
    );
    expect(p.oversold).toBe(false);
    expect(p.realizedPnl.toString()).toBe("50");
  });
});

describe("cashAmount", () => {
  it("signs by type", () => {
    expect(
      cashAmount(
        { type: "buy", quantity: "10", price: "100", fees: "5" },
        1,
      ).toString(),
    ).toBe("-1005");
    expect(
      cashAmount(
        { type: "sell", quantity: "10", price: "100", fees: "5" },
        1,
      ).toString(),
    ).toBe("995");
    expect(cashAmount({ type: "coupon", amount: "30" }, 1).toString()).toBe(
      "30",
    );
    expect(cashAmount({ type: "withdrawal", amount: "50" }, 1).toString()).toBe(
      "-50",
    );
    expect(cashAmount({ type: "fee", amount: "3,5" }, 1).toString()).toBe(
      "-3.5",
    );
    expect(
      cashAmount(
        { type: "buy", quantity: "1000", price: "65.5" },
        100,
      ).toString(),
    ).toBe("-655");
  });
});

describe("interest in units (earn / staking)", () => {
  it("adds units at zero cost, lowering the average cost", () => {
    const p = computePosition(
      [
        {
          date: "2025-12-01",
          type: "buy",
          quantity: "0.04284639",
          price: "85807.97",
          fees: "0",
          amount: "0",
        },
        {
          date: "2026-12-12",
          type: "interest",
          quantity: "0.00047541",
          price: null,
          fees: "0",
          amount: "0",
        },
      ],
      1,
    );
    expect(p.quantity.toString()).toBe("0.0433218");
    expect(p.costBasis.toFixed(2)).toBe("3676.56");
    expect(p.avgCost.lt(85807.97)).toBe(true);
  });
});
