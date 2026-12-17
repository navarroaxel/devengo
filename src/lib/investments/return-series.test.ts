import { describe, expect, it } from "vitest";
import { chartDates, lastOnOrBefore } from "./return-series";

describe("chartDates", () => {
  it("runs month-ends from the first flow's month, then today", () => {
    expect(chartDates("2026-10-15", "2026-12-17")).toEqual([
      "2026-10-31",
      "2026-11-30",
      "2026-12-17",
    ]);
  });

  it("handles leap-year February and year ends", () => {
    expect(chartDates("2023-12-05", "2024-03-10")).toEqual([
      "2023-12-31",
      "2024-01-31",
      "2024-02-29",
      "2024-03-10",
    ]);
  });

  it("is just today when everything happened this month", () => {
    expect(chartDates("2026-12-02", "2026-12-17")).toEqual(["2026-12-17"]);
  });

  it("does not repeat today when it is a month-end", () => {
    expect(chartDates("2026-11-02", "2026-11-30")).toEqual(["2026-11-30"]);
  });
});

describe("lastOnOrBefore", () => {
  const rows = [{ date: "2024-01-31" }, { date: "2024-02-29" }];
  it("finds the latest row not after the date", () => {
    expect(lastOnOrBefore(rows, "2024-02-15")).toEqual(rows[0]);
    expect(lastOnOrBefore(rows, "2024-02-29")).toEqual(rows[1]);
    expect(lastOnOrBefore(rows, "2024-01-01")).toBeNull();
  });
});
