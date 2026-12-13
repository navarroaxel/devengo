import { describe, expect, it } from "vitest";
import { businessToday, isMonth, monthRange, shortDate } from "./dates";

describe("businessToday", () => {
  it("uses the Buenos Aires calendar day, not the UTC one", () => {
    // 01:30 UTC is still the previous evening in UTC-3.
    expect(businessToday(new Date("2025-03-10T01:30:00Z"))).toBe("2025-03-09");
  });

  it("rolls over at local midnight (03:00 UTC)", () => {
    expect(businessToday(new Date("2025-03-10T02:59:59Z"))).toBe("2025-03-09");
    expect(businessToday(new Date("2025-03-10T03:00:00Z"))).toBe("2025-03-10");
  });

  it("crosses year boundaries correctly", () => {
    expect(businessToday(new Date("2026-01-01T02:00:00Z"))).toBe("2025-12-31");
  });
});

describe("monthRange", () => {
  it("returns first and last day", () => {
    expect(monthRange("2025-01")).toEqual({
      from: "2025-01-01",
      to: "2025-01-31",
    });
    expect(monthRange("2025-04").to).toBe("2025-04-30");
  });

  it("handles leap years", () => {
    expect(monthRange("2024-02").to).toBe("2024-02-29");
    expect(monthRange("2025-02").to).toBe("2025-02-28");
    expect(monthRange("2100-02").to).toBe("2100-02-28");
    expect(monthRange("2000-02").to).toBe("2000-02-29");
  });

  it("handles December without overflowing the year", () => {
    expect(monthRange("2025-12")).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });
});

describe("isMonth", () => {
  it("accepts yyyy-MM", () => {
    expect(isMonth("2025-01")).toBe(true);
    expect(isMonth("2025-12")).toBe(true);
  });

  it("rejects out-of-range months, bad shapes and empties", () => {
    for (const v of ["2025-00", "2025-13", "2025-1", "25-01", "2025-01-01", ""])
      expect(isMonth(v)).toBe(false);
    expect(isMonth(undefined)).toBe(false);
  });
});

describe("shortDate", () => {
  it("omits the year when it matches today's", () => {
    expect(shortDate("2025-12-10", "2025-06-01", "en")).toBe("Dec 10");
  });

  it("shows a two-digit year otherwise", () => {
    expect(shortDate("2024-12-10", "2025-06-01", "en")).toMatch(
      /^Dec 10, \W?24$/,
    );
  });

  it("strips the abbreviation dot in Spanish and is not shifted by timezone", () => {
    // September is "sep" or "sept" depending on the ICU build; either way it
    // must be the 1st of September, not "31 ago" from a day shift.
    expect(shortDate("2025-09-01", "2025-06-01", "es")).toMatch(/^1 sept?$/);
  });
});
