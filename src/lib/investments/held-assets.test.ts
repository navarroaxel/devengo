import { describe, expect, it } from "vitest";
import { heldAssetKeys, type HeldRow } from "./held-assets";

let n = 0;
const row = (over: Partial<HeldRow>): HeldRow => ({
  accountId: "a1",
  instrumentId: "i1",
  symbol: "SPY.AR",
  divisor: 1,
  date: `2026-01-${String(++n).padStart(2, "0")}`,
  type: "buy",
  quantity: "10",
  price: "100",
  fees: "0",
  amount: "-1000",
  ...over,
});

describe("heldAssetKeys", () => {
  it("is held after a buy and keyed by the underlying", () => {
    expect([...heldAssetKeys([row({})])]).toEqual(["SPY"]);
  });
  it("is not held once everything was sold", () => {
    expect(heldAssetKeys([row({}), row({ type: "sell" })]).size).toBe(0);
  });
  it("keeps a position when a sale came before the buy (partial history)", () => {
    const rows = [
      row({ type: "sell", date: "2026-01-01" }),
      row({ type: "buy", date: "2026-01-02" }),
    ];
    expect([...heldAssetKeys(rows)]).toEqual(["SPY"]);
  });
  it("is held if any account has a position", () => {
    const rows = [
      row({ accountId: "a1" }),
      row({ accountId: "a2", type: "sell", quantity: "50" }),
    ];
    expect([...heldAssetKeys(rows)]).toEqual(["SPY"]);
  });
  it("counts in-kind interest as a position", () => {
    const rows = [row({ type: "interest", price: null, amount: "0" })];
    expect([...heldAssetKeys(rows)]).toEqual(["SPY"]);
  });
  it("merges listings of the same underlying", () => {
    const rows = [
      row({ symbol: "SPY", instrumentId: "i2" }),
      row({ symbol: "SPY.AR", instrumentId: "i1" }),
    ];
    expect(heldAssetKeys(rows).size).toBe(1);
  });
  it("handles a long history in one account", () => {
    // 20k trades used to cost ~200M array copies while grouping.
    const rows = Array.from({ length: 20_000 }, (_, i) =>
      row({ date: `2026-01-01`, quantity: "1", amount: `-${i}` }),
    );
    const started = performance.now();
    expect([...heldAssetKeys(rows)]).toEqual(["SPY"]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
