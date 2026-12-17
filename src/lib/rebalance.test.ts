import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { proRata, rebalancePlan, splitContribution } from "./rebalance";

const input = (variable: number, fixed: number, target: number) => ({
  variable: new Decimal(variable),
  fixed: new Decimal(fixed),
  target,
});

describe("rebalancePlan", () => {
  it("buys variable income when it is short of the goal", () => {
    const p = rebalancePlan(input(4000, 6000, 60));
    expect(p.current.toNumber()).toBe(40);
    expect(p.buy).toBe("variable");
    // Moving 2000 gives 6000 / 10000.
    expect(p.move.toNumber()).toBe(2000);
    // 5000 of new money gives 9000 / 15000.
    expect(p.fresh?.toNumber()).toBe(5000);
  });

  it("buys fixed income when variable income is over the goal", () => {
    const p = rebalancePlan(input(8000, 2000, 50));
    expect(p.buy).toBe("fixed");
    expect(p.move.toNumber()).toBe(3000);
    // 6000 of new money gives 8000 / 16000.
    expect(p.fresh?.toNumber()).toBe(6000);
  });

  it("suggests nothing within the tolerance", () => {
    const p = rebalancePlan(input(5050, 4950, 50));
    expect(p.buy).toBeNull();
    expect(p.move.toNumber()).toBe(0);
    expect(rebalancePlan(input(5050, 4950, 50), 0.1).buy).toBe("fixed");
  });

  it("has no new-money answer for a goal the other side makes unreachable", () => {
    expect(rebalancePlan(input(5000, 5000, 100)).fresh).toBeNull();
    expect(rebalancePlan(input(5000, 5000, 0)).fresh).toBeNull();
    expect(rebalancePlan(input(5000, 5000, 100)).move.toNumber()).toBe(5000);
  });

  it("suggests nothing with nothing held", () => {
    expect(rebalancePlan(input(0, 0, 60)).buy).toBeNull();
  });
});

describe("splitContribution", () => {
  it("sends everything to the short side while it stays short", () => {
    const s = splitContribution(input(4000, 6000, 60), new Decimal(1000));
    expect(s.variable.toNumber()).toBe(1000);
    expect(s.fixed.toNumber()).toBe(0);
    expect(s.after.toFixed(2)).toBe("45.45");
  });

  it("splits once the amount is enough to land on the goal", () => {
    const s = splitContribution(input(4000, 6000, 60), new Decimal(10000));
    // 20000 * 60% = 12000 in variable income.
    expect(s.variable.toNumber()).toBe(8000);
    expect(s.fixed.toNumber()).toBe(2000);
    expect(s.after.toNumber()).toBe(60);
  });

  it("puts nothing into a side that is already over", () => {
    const s = splitContribution(input(8000, 2000, 50), new Decimal(1000));
    expect(s.variable.toNumber()).toBe(0);
    expect(s.fixed.toNumber()).toBe(1000);
  });

  it("starts an empty portfolio on the goal", () => {
    const s = splitContribution(input(0, 0, 70), new Decimal(1000));
    expect(s.variable.toNumber()).toBe(700);
    expect(s.after.toNumber()).toBe(70);
  });

  it("is empty for no amount", () => {
    expect(
      splitContribution(input(1, 1, 50), new Decimal(0)).variable.toNumber(),
    ).toBe(0);
  });
});

describe("proRata", () => {
  const items = [
    { key: "A", value: new Decimal(600) },
    { key: "B", value: new Decimal(300) },
    { key: "C", value: new Decimal(100) },
    { key: "Z", value: new Decimal(0) },
  ];

  it("spreads the amount by size, largest first", () => {
    expect(
      proRata(items, new Decimal(500), "other").map((l) => [
        l.key,
        l.amount.toNumber(),
      ]),
    ).toEqual([
      ["A", 300],
      ["B", 150],
      ["C", 50],
    ]);
  });

  it("folds what is past the limit into one line", () => {
    expect(
      proRata(items, new Decimal(500), "other", 1).map((l) => [
        l.key,
        l.amount.toNumber(),
      ]),
    ).toEqual([
      ["A", 300],
      ["other", 200],
    ]);
  });

  it("is empty with nothing held or nothing to spread", () => {
    expect(proRata([], new Decimal(500), "other")).toEqual([]);
    expect(proRata(items, new Decimal(0), "other")).toEqual([]);
  });
});

describe("rounding to cents", () => {
  const d = (v: string | number) => new Decimal(v);
  const sum = (rows: { amount: Decimal }[]) =>
    rows.reduce((t, r) => t.plus(r.amount), d(0));

  it("spreads 200 over three equal holdings without exceeding it", () => {
    const rows = proRata(
      [
        { key: "A", value: d(100) },
        { key: "B", value: d(100) },
        { key: "C", value: d(100) },
      ],
      d(200),
      "other",
    );
    expect(sum(rows).toFixed(2)).toBe("200.00");
    expect(rows.map((r) => r.amount.toFixed(2)).sort()).toEqual([
      "66.66",
      "66.67",
      "66.67",
    ]);
  });

  it("keeps the lines adding up to the amount when some fold into Others", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({
      key: `K${i}`,
      value: d(10 + i),
    }));
    expect(sum(proRata(items, d("1234.57"), "other")).toFixed(2)).toBe(
      "1234.57",
    );
  });

  it("splits a contribution into two halves that add up to the amount", () => {
    const r = splitContribution(
      { variable: d(100), fixed: d(100), target: 50 },
      d("100.01"),
    );
    expect(r.variable.plus(r.fixed).toFixed(2)).toBe("100.01");
  });

  it("never spends more than typed and keeps the share for less than a cent", () => {
    const base = { variable: d(100), fixed: d(100), target: 50 };
    const r = splitContribution(base, d("100.009"));
    expect(r.variable.plus(r.fixed).toFixed(2)).toBe("100.00");
    const tiny = splitContribution(base, d("0.001"));
    expect(tiny.variable.plus(tiny.fixed).isZero()).toBe(true);
    expect(tiny.after.toFixed(1)).toBe("50.0");
  });
});
