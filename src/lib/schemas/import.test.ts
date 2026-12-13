import { describe, expect, it } from "vitest";
import { importInputSchema, importRowSchema } from "./import";

const row = {
  date: "2025-03-10",
  amount: "-1500.50",
  description: "Coffee",
  categoryName: null,
  accountName: null,
  currency: null,
};

describe("importRowSchema", () => {
  it("accepts signed dot-decimal amounts", () => {
    for (const amount of ["10", "-10", "0.5", "-1500.50"])
      expect(importRowSchema.safeParse({ ...row, amount }).success).toBe(true);
  });

  it("rejects comma decimals, thousand separators and blanks", () => {
    for (const amount of ["1,5", "1.000,00", "", "+5", "-", "1."])
      expect(importRowSchema.safeParse({ ...row, amount }).success).toBe(false);
  });

  it("rejects non-ISO dates and overlong text", () => {
    expect(
      importRowSchema.safeParse({ ...row, date: "2025-3-1" }).success,
    ).toBe(false);
    expect(
      importRowSchema.safeParse({ ...row, description: "x".repeat(201) })
        .success,
    ).toBe(false);
  });
});

describe("importInputSchema", () => {
  const valid = {
    filename: "x.csv",
    defaultAccountId: "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11",
    createMissingCategories: true,
    rowsTotal: 1,
    rows: [row],
  };

  it("accepts a valid payload and an empty row list", () => {
    expect(importInputSchema.safeParse(valid).success).toBe(true);
    expect(
      importInputSchema.safeParse({ ...valid, rows: [], rowsTotal: 0 }).success,
    ).toBe(true);
  });

  it("caps the batch at 20000 rows", () => {
    const rows = Array.from({ length: 20001 }, () => row);
    expect(importInputSchema.safeParse({ ...valid, rows }).success).toBe(false);
  });

  it("rejects a negative rowsTotal and a non-uuid account", () => {
    expect(
      importInputSchema.safeParse({ ...valid, rowsTotal: -1 }).success,
    ).toBe(false);
    expect(
      importInputSchema.safeParse({ ...valid, defaultAccountId: "1" }).success,
    ).toBe(false);
  });
});
