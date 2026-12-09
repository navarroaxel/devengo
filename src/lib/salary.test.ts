import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  averageRate,
  isBusinessDay,
  lastBusinessDay,
  monthsBetween,
  nextBusinessDay,
  payroll,
  rateWindow,
  salaryArs,
} from "./salary";

const none = new Set<string>();

describe("rateWindow", () => {
  it("runs from the 16th of the previous month to the 15th", () => {
    expect(rateWindow("2026-11")).toEqual({
      from: "2026-10-16",
      to: "2026-11-15",
    });
  });
  it("crosses the year in January", () => {
    expect(rateWindow("2027-01")).toEqual({
      from: "2026-12-16",
      to: "2027-01-15",
    });
  });
});

describe("business days", () => {
  it("skips weekends and holidays", () => {
    expect(isBusinessDay("2026-11-14", none)).toBe(false); // Saturday
    expect(isBusinessDay("2026-11-15", none)).toBe(false); // Sunday
    expect(isBusinessDay("2026-11-09", new Set(["2026-11-09"]))).toBe(false);
    expect(isBusinessDay("2026-11-10", none)).toBe(true);
  });

  it("rolls a weekend or holiday forward to the next business day", () => {
    expect(nextBusinessDay("2026-12-20", none)).toBe("2026-12-21"); // Sunday
    expect(nextBusinessDay("2027-02-20", none)).toBe("2027-02-22"); // Saturday
    expect(nextBusinessDay("2026-12-21", none)).toBe("2026-12-21");
    expect(
      nextBusinessDay("2026-12-24", new Set(["2026-12-24", "2026-12-25"])),
    ).toBe("2026-12-28");
  });

  it("payday is the last business day of the month", () => {
    expect(lastBusinessDay("2026-11", none)).toBe("2026-11-30"); // Monday
    expect(lastBusinessDay("2026-10", none)).toBe("2026-10-30"); // 31st is Saturday
    expect(lastBusinessDay("2026-12", new Set(["2026-12-31"]))).toBe(
      "2026-12-30",
    );
  });
});

describe("averageRate", () => {
  it("only samples business days", () => {
    // Fri 13 -> 100, Sat 14 -> 999, Sun 15 -> 999, Mon 16 -> 200
    const q = new Map([
      ["2026-11-13", 100],
      ["2026-11-14", 999],
      ["2026-11-15", 999],
      ["2026-11-16", 200],
    ]);
    const r = averageRate(q, none, "2026-11-13", "2026-11-16")!;
    expect(r.days).toBe(2);
    expect(r.rate.toString()).toBe("150");
  });

  it("excludes holidays even when the source has a quote", () => {
    const q = new Map([
      ["2026-11-09", 1000],
      ["2026-11-10", 1010],
    ]);
    const r = averageRate(
      q,
      new Set(["2026-11-09"]),
      "2026-11-09",
      "2026-11-10",
    )!;
    expect(r.rate.toString()).toBe("1010");
  });

  it("returns null with no samples", () => {
    expect(averageRate(new Map(), none, "2026-11-01", "2026-11-05")).toBeNull();
  });
});

describe("salaryArs / monthsBetween", () => {
  it("multiplies and rounds to the cent", () => {
    expect(salaryArs("6000", "1507.5").toString()).toBe("9045000");
    expect(salaryArs("6000", "1507.123456").toFixed(2)).toBe("9042740.74");
  });
  it("lists months across years", () => {
    expect(monthsBetween("2026-11", "2027-02")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });
});

describe("payroll", () => {
  const rules = {
    contributionCapArs: "4769631.49",
    contributionPct: 17,
    incomeTaxArs: 1_350_000,
  };
  it("caps the contributions base and subtracts the income tax", () => {
    const r = payroll(9_060_000, rules);
    expect(r.contributions.toFixed(2)).toBe("810837.35");
    expect(r.net.toFixed(2)).toBe("6899162.65");
  });
  it("charges contributions on the whole gross below the cap", () => {
    const r = payroll(4_000_000, { ...rules, incomeTaxArs: 0 });
    expect(r.contributions.toNumber()).toBe(680_000);
    expect(r.net.toNumber()).toBe(3_320_000);
  });
  it("has no cap when none is set", () => {
    const r = payroll(10_000_000, { ...rules, contributionCapArs: null });
    expect(new Decimal(r.contributions).toNumber()).toBe(1_700_000);
  });
});
