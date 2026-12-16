import { describe, expect, it } from "vitest";
import { sellOversells } from "./oversell";
import type { PositionTxn } from "./positions";

const buy = (quantity: string, date = "2026-01-01"): PositionTxn => ({
  date,
  type: "buy",
  quantity,
  price: "100",
  fees: "0",
  amount: "0",
});
const sell = (quantity: string, date = "2026-02-01"): PositionTxn => ({
  ...buy(quantity, date),
  type: "sell",
});

describe("sellOversells", () => {
  it("allows selling up to what is held", () => {
    expect(sellOversells([buy("10")], sell("10"), 1)).toBe(false);
    expect(sellOversells([buy("10")], sell("3"), 1)).toBe(false);
  });

  it("rejects selling more than is held", () => {
    expect(sellOversells([buy("10")], sell("10.00000001"), 1)).toBe(true);
  });

  it("counts a concurrent sale that is already stored", () => {
    // Two tabs sold 7 each from 10: whichever sees the other must back out.
    expect(sellOversells([buy("10"), sell("7")], sell("7"), 1)).toBe(true);
  });

  it("catches every one of several concurrent sales", () => {
    // Three tabs sold 7 of 10; each one reading all three must back out.
    const stored = [buy("10"), sell("7"), sell("7")];
    expect(sellOversells(stored, sell("7"), 1)).toBe(true);
  });

  it("does not depend on the order same-day rows come back in", () => {
    const day = "2026-02-01";
    const stored = [sell("7", day), buy("10", day)];
    // Sale first or buy first, the second sale of 7 against 10 is refused.
    expect(sellOversells(stored, sell("7", day), 1)).toBe(true);
    expect(sellOversells([...stored].reverse(), sell("7", day), 1)).toBe(true);
  });

  it("does not let more uncovered units through a position already short", () => {
    // 5 sold with nothing bought: another sale with nothing to cover it.
    expect(sellOversells([sell("5")], sell("1", "2026-03-01"), 1)).toBe(true);
  });

  it("does not block a position that was already short", () => {
    // A sale of 5 with no buys before it (partial import): selling 1 more
    // is not what made it short.
    expect(
      sellOversells(
        [sell("5"), buy("4", "2026-03-01")],
        sell("1", "2026-04-01"),
        1,
      ),
    ).toBe(false);
  });

  it("judges an edit against the sale as it was", () => {
    // 10 bought, 7 and 7 sold: the second sale is 4 short already.
    const first = sell("7", "2026-02-01");
    const second = sell("7", "2026-02-02");
    const others = [buy("10"), first];
    // Same quantity, only the price changed: not made any worse.
    expect(sellOversells(others, { ...second, price: "120" }, 1, second)).toBe(
      false,
    );
    // Fewer units: improves it.
    expect(sellOversells(others, sell("5", "2026-02-02"), 1, second)).toBe(
      false,
    );
    // More units: still refused.
    expect(sellOversells(others, sell("9", "2026-02-02"), 1, second)).toBe(
      true,
    );
  });
});
