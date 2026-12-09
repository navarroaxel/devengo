import { describe, expect, it } from "vitest";
import type { RateLookup } from "./fx";
import { summarize } from "./summary";

const lookup: RateLookup = async (date) =>
  date >= "2026-01-02" ? "1000" : null;

describe("summarize", () => {
  it("totals income and expenses in ARS and USD", async () => {
    const s = await summarize(
      [
        {
          date: "2026-01-02",
          amount: "-50000",
          currency: "ARS",
          categoryId: "a",
        },
        {
          date: "2026-01-03",
          amount: "200000",
          currency: "ARS",
          categoryId: "b",
        },
        { date: "2026-01-03", amount: "-10", currency: "USD", categoryId: "a" },
      ],
      lookup,
    );
    expect(s.ars.expense.toString()).toBe("60000");
    expect(s.ars.income.toString()).toBe("200000");
    expect(s.usd.expense.toString()).toBe("60");
    expect(s.byCategory.get("a")!.usd.expense.toString()).toBe("60");
  });

  it("counts rows it cannot convert", async () => {
    const s = await summarize(
      [
        { date: "2026-01-01", amount: "-1", currency: "ARS", categoryId: null },
        { date: "2026-01-03", amount: "-1", currency: "BTC", categoryId: null },
      ],
      lookup,
    );
    expect(s.unconverted).toBe(2);
  });
});
