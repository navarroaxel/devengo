import { describe, expect, it } from "vitest";
import { historyMonths, historyTable, rangeStart } from "./income-history";

describe("rangeStart", () => {
  it("starts six or twelve closed months back, or nowhere for 'all'", () => {
    expect(rangeStart("6", "2026-12")).toBe("2026-06");
    expect(rangeStart("12", "2026-12")).toBe("2025-12");
    expect(rangeStart("all", "2026-12")).toBeNull();
  });
});

describe("historyMonths", () => {
  it("covers the closed months plus the current one", () => {
    const m = historyMonths("6", "2026-12", null);
    expect(m).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(historyMonths("12", "2026-12", null)).toHaveLength(13);
  });

  it("goes back to the first income for 'all'", () => {
    const m = historyMonths("all", "2026-12", "2025-10");
    expect(m[0]).toBe("2025-10");
    expect(m.at(-1)).toBe("2026-12");
    expect(m).toHaveLength(15);
  });

  it("never drops below the six months the chart draws", () => {
    expect(historyMonths("all", "2026-12", "2026-11")).toEqual(
      historyMonths("6", "2026-12", null),
    );
    expect(historyMonths("all", "2026-12", null)).toEqual(
      historyMonths("6", "2026-12", null),
    );
  });
});

describe("historyTable", () => {
  const months = [
    { month: "2026-10", salary: "100", billing: "50" },
    { month: "2026-11", salary: "0", billing: "70.5" },
    { month: "2026-12", salary: "10", billing: "5" },
  ];

  it("lists the newest month first and sums salary and invoicing", () => {
    const { rows } = historyTable(months, "2026-12");
    expect(rows.map((r) => r.month)).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(rows[1].total.toFixed(2)).toBe("70.50");
  });

  it("flags the current month and keeps it out of the totals", () => {
    const { rows, closed } = historyTable(months, "2026-12");
    expect(rows.map((r) => r.inProgress)).toEqual([true, false, false]);
    expect(closed.total.toFixed(2)).toBe("220.50");
    expect(closed.average.toFixed(2)).toBe("110.25");
  });

  it("has a zero average when no month is closed", () => {
    expect(historyTable([months[2]], "2026-12").closed.average.isZero()).toBe(
      true,
    );
  });
});
