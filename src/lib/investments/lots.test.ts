import { describe, expect, it } from "vitest";
import { openLots } from "./lots";
import type { PositionTxn } from "./positions";

const tx = (o: Partial<PositionTxn>): PositionTxn => ({
  date: "2026-01-01",
  type: "buy",
  quantity: null,
  price: null,
  fees: "0",
  amount: "0",
  ...o,
});

describe("openLots", () => {
  it("lists each buy with its price, quantity and cost", () => {
    const l = openLots(
      [
        tx({ date: "2025-12-01", quantity: "0.5", price: "332.84" }),
        tx({ date: "2025-12-11", quantity: "2.5", price: "687.64", fees: "1" }),
      ],
      1,
    );
    expect(
      l.map((x) => [x.date, x.quantity.toString(), x.cost.toFixed(2)]),
    ).toEqual([
      ["2025-12-01", "0.5", "166.42"],
      ["2025-12-11", "2.5", "1720.10"],
    ]);
  });

  it("sells consume the oldest lots first, splitting one if needed", () => {
    const l = openLots(
      [
        tx({ date: "2026-01-01", quantity: "2", price: "100" }),
        tx({ date: "2026-02-01", quantity: "3", price: "200" }),
        tx({ date: "2026-03-01", type: "sell", quantity: "3", price: "250" }),
      ],
      1,
    );
    expect(l).toHaveLength(1);
    expect(l[0].date).toBe("2026-02-01");
    expect(l[0].quantity.toString()).toBe("2");
    expect(l[0].cost.toString()).toBe("400"); // 2 of 3 units at 200
  });

  it("fully sold positions have no lots", () => {
    expect(
      openLots(
        [
          tx({ quantity: "1", price: "10" }),
          tx({ date: "2026-02-01", type: "sell", quantity: "1", price: "12" }),
        ],
        1,
      ),
    ).toEqual([]);
  });

  it("merges interest units into one zero-cost row", () => {
    const l = openLots(
      [
        tx({ date: "2025-12-01", quantity: "1000", price: "1" }),
        tx({ date: "2026-12-10", type: "interest", quantity: "2.5" }),
        tx({ date: "2026-12-11", type: "interest", quantity: "2.6" }),
      ],
      1,
    );
    expect(l).toHaveLength(2);
    expect(l[1]).toMatchObject({ kind: "interest", date: "2026-12-11" });
    expect(l[1].quantity.toString()).toBe("5.1");
    expect(l[1].cost.toString()).toBe("0");
  });

  it("respects the quote divisor for bonds", () => {
    const l = openLots([tx({ quantity: "1000", price: "60" })], 100);
    expect(l[0].cost.toString()).toBe("600");
  });
});
