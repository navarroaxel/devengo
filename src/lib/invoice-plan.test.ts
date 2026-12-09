import { describe, expect, it } from "vitest";
import { invoiceAmount, lastDayOfMonth } from "./invoice-plan";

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
