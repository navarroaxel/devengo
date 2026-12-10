import { describe, expect, it } from "vitest";
import { rateRows, type StoredRate } from "./fx-display";

const stored = (date: string, rate: string, prev: string): StoredRate => ({
  rateType: "oficial",
  date,
  rate,
  prevRate: prev,
});

describe("rateRows", () => {
  it("uses the live quote and measures against the last stored close", () => {
    const [row] = rateRows(
      ["oficial"],
      [stored("2026-12-09", "1645", "1645")],
      { oficial: { buy: "1605", sell: "1655" } },
      "2026-12-10",
    );
    expect(row).toMatchObject({
      rate: "1655",
      buy: "1605",
      reference: "1645",
      date: "2026-12-10",
    });
  });

  it("measures against the previous row when today is already stored", () => {
    const [row] = rateRows(
      ["oficial"],
      [stored("2026-12-10", "1650", "1645")],
      { oficial: { buy: "1605", sell: "1655" } },
      "2026-12-10",
    );
    expect(row.reference).toBe("1645");
  });

  it("falls back to the stored rate when the live source is down", () => {
    const [row] = rateRows(
      ["oficial"],
      [stored("2026-12-09", "1645", "1640")],
      {},
      "2026-12-10",
    );
    expect(row).toMatchObject({
      rate: "1645",
      buy: null,
      reference: "1640",
      date: "2026-12-09",
    });
  });

  it("still shows live quotes for types with no stored history", () => {
    const rows = rateRows(
      ["oficial", "blue"],
      [],
      { oficial: { buy: "1605", sell: "1655" } },
      "2026-12-10",
    );
    expect(rows).toEqual([
      {
        rateType: "oficial",
        rate: "1655",
        buy: "1605",
        reference: null,
        date: "2026-12-10",
      },
    ]);
  });
});
