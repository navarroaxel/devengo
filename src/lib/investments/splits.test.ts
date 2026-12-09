import { describe, expect, it } from "vitest";
import { adjustForSplits, readSplits } from "./splits";

const q = (date: string, close: string) => ({ date, close });

describe("adjustForSplits", () => {
  it("divides closes before the split date and leaves the rest", () => {
    const out = adjustForSplits(
      [
        q("2026-05-28", "56000"),
        q("2026-05-29", "18760"),
        q("2026-06-01", "19000"),
      ],
      [{ date: "2026-05-29", ratio: 3 }],
    );
    expect(out.map((r) => Number(r.close).toFixed(2))).toEqual([
      "18666.67",
      "18760.00",
      "19000.00",
    ]);
  });
  it("chains several splits", () => {
    const out = adjustForSplits(
      [q("2020-01-01", "100"), q("2023-01-01", "100"), q("2025-01-01", "100")],
      [
        { date: "2022-01-01", ratio: 2 },
        { date: "2024-01-01", ratio: 5 },
      ],
    );
    expect(out.map((r) => Number(r.close))).toEqual([10, 20, 100]);
  });
  it("is a no-op without splits", () => {
    const rows = [q("2026-01-01", "1")];
    expect(adjustForSplits(rows, [])).toBe(rows);
  });
});

describe("readSplits", () => {
  it("keeps valid entries only", () => {
    expect(
      readSplits({
        splits: [
          { date: "2026-05-29", ratio: 3 },
          { date: "bad", ratio: 2 },
          { date: "2026-01-01", ratio: 0 },
        ],
      }),
    ).toEqual([{ date: "2026-05-29", ratio: 3 }]);
    expect(readSplits(null)).toEqual([]);
    expect(readSplits({})).toEqual([]);
  });
});
