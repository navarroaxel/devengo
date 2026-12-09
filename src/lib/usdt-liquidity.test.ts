import { describe, expect, it } from "vitest";
import { bestBid } from "./usdt-liquidity";

describe("bestBid", () => {
  it("picks the highest price after fees, not the highest quoted bid", () => {
    const best = bestBid([
      { id: "belo", bid: 1739, netBid: 1739, netAsk: 1759 },
      { id: "fiwind", bid: 1740, netBid: 1740, netAsk: 1755 },
      { id: "satoshitango", bid: 1749.83, netBid: 1741.08, netAsk: 1786.45 },
    ]);
    expect(best?.id).toBe("satoshitango");
  });

  it("ranks by net price even when the raw bid is lower", () => {
    const best = bestBid([
      { id: "a", bid: 1750, netBid: 1735, netAsk: 1760 },
      { id: "b", bid: 1745, netBid: 1745, netAsk: 1750 },
    ]);
    expect(best?.id).toBe("b");
  });

  it("returns null when there are no quotes", () => {
    expect(bestBid([])).toBeNull();
  });
});
