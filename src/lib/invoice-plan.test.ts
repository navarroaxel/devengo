import { describe, expect, it } from "vitest";
import { dueInvoices, invoiceAmount, lastDayOfMonth } from "./invoice-plan";

describe("invoice plan", () => {
  it("finds the last day of the month, leap years included", () => {
    expect(lastDayOfMonth("2026-11")).toBe("2026-11-30");
    expect(lastDayOfMonth("2026-12")).toBe("2026-12-31");
    expect(lastDayOfMonth("2028-02")).toBe("2028-02-29");
  });
  it("multiplies units by the unit value to the cent", () => {
    expect(invoiceAmount("3491.62", "1028.09").toString()).toBe("3589699.61");
  });
});

describe("dueInvoices", () => {
  const plan = {
    name: "Consulting",
    unitName: "hours",
    units: "100",
    unitValueArs: "1500.5",
    refPrefix: "inv",
    startMonth: "2026-10",
  };

  it("accrues each month on its last day, current month only once it ended", () => {
    const dates = (today: string) =>
      dueInvoices(plan, today).map((i) => i.date);
    expect(dates("2026-12-15")).toEqual(["2026-10-31", "2026-11-30"]);
    expect(dates("2026-12-31")).toEqual([
      "2026-10-31",
      "2026-11-30",
      "2026-12-31",
    ]);
  });

  it("returns nothing before the first month has ended", () => {
    expect(dueInvoices(plan, "2026-10-30")).toEqual([]);
    expect(dueInvoices(plan, "2026-09-15")).toEqual([]);
  });

  it("builds a stable external ref, description and amount", () => {
    const [first] = dueInvoices(plan, "2026-11-01");
    expect(first.externalRef).toBe("inv:2026-10");
    expect(first.description).toBe(
      "Consulting 2026-10: 100.00 hours x 1500.50",
    );
    expect(first.amount.toString()).toBe("150050");
  });

  it("crosses the year boundary", () => {
    const refs = dueInvoices(
      { ...plan, startMonth: "2026-12" },
      "2027-02-10",
    ).map((i) => i.externalRef);
    expect(refs).toEqual(["inv:2026-12", "inv:2027-01"]);
  });
});
