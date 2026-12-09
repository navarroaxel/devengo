import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  bondEvents,
  collapseEarn,
  groupByMonth,
  type CashEvent,
} from "./cash-calendar";

const d = (v: number) => new Decimal(v);
const info = { symbol: "BND", accountName: "Broker", currency: "USD" };

describe("bondEvents", () => {
  it("splits interest and amortization and drops zeros", () => {
    const both = bondEvents(
      { date: "2027-01-09", interest: d(5), amortization: d(20) },
      info,
    );
    expect(both.map((e) => [e.kind, e.amount.toNumber()])).toEqual([
      ["interest", 5],
      ["amortization", 20],
    ]);
    const onlyInterest = bondEvents(
      { date: "2027-07-09", interest: d(5), amortization: d(0) },
      info,
    );
    expect(onlyInterest).toHaveLength(1);
  });
});

describe("groupByMonth", () => {
  const ev = (
    date: string,
    kind: CashEvent["kind"],
    n: number,
    symbol = "BND",
  ) => ({ ...info, symbol, date, kind, amount: d(n) }) as CashEvent;
  const events = [
    ev("2027-02-10", "interest", 4),
    ev("2027-01-09", "interest", 5),
    ev("2027-01-09", "amortization", 20),
    ev("2027-01-20", "earn", 1, "USDT"),
  ];

  it("groups by month, oldest first, with totals per kind", () => {
    const g = groupByMonth(events, (e) => e.amount);
    expect(g.map((x) => x.month)).toEqual(["2027-01", "2027-02"]);
    expect(g[0].total.toNumber()).toBe(26);
    expect(g[0].byKind.amortization.toNumber()).toBe(20);
    expect(g[0].byKind.earn.toNumber()).toBe(1);
    expect(g[0].events.map((e) => e.date)).toEqual([
      "2027-01-09",
      "2027-01-09",
      "2027-01-20",
    ]);
    // Crypto interest closes the month even when dated before a bond payment.
    const mixed = groupByMonth(
      [ev("2027-01-25", "interest", 1), ev("2027-01-05", "earn", 1, "USDT")],
      (e) => e.amount,
    );
    expect(mixed[0].events.map((e) => e.kind)).toEqual(["interest", "earn"]);
  });

  it("converts through toDisplay and respects the horizon", () => {
    const g = groupByMonth(events, (e) => e.amount.mul(2), "2027-01-31");
    expect(g).toHaveLength(1);
    expect(g[0].total.toNumber()).toBe(52);
  });
});

describe("collapseEarn", () => {
  const e = (
    date: string,
    kind: CashEvent["kind"],
    n: number,
    symbol = "USDT",
  ) => ({ ...info, symbol, date, kind, amount: d(n) }) as CashEvent;

  it("folds a month of daily payouts into one event", () => {
    const r = collapseEarn([
      e("2027-01-01", "earn", 1),
      e("2027-01-02", "earn", 2),
      e("2027-01-03", "earn", 3),
      e("2027-02-01", "earn", 4),
      e("2027-01-09", "interest", 5, "BND"),
    ]);
    const jan = r.find(
      (x) => x.kind === "earn" && x.date.startsWith("2027-01"),
    );
    expect(jan?.amount.toNumber()).toBe(6);
    expect(jan?.count).toBe(3);
    expect(jan?.date).toBe("2027-01-03");
    expect(r.filter((x) => x.kind === "earn")).toHaveLength(2);
    expect(r.filter((x) => x.kind === "interest")).toHaveLength(1);
  });

  it("keeps different assets apart", () => {
    const r = collapseEarn([
      e("2027-01-01", "earn", 1, "USDT"),
      e("2027-01-01", "earn", 1, "USDC"),
    ]);
    expect(r).toHaveLength(2);
  });
});
