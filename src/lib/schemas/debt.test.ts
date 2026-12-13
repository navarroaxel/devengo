import { describe, expect, it } from "vitest";
import { debtPaymentSchema, debtSchema } from "./debt";

const id = "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11";

describe("debtSchema", () => {
  const valid = {
    creditor: "  Mom ",
    currency: "USD",
    amount: "1500,50",
    date: "2025-03-10",
    note: "",
  };

  it("accepts a valid debt and trims the creditor", () => {
    const r = debtSchema.parse(valid);
    expect(r.creditor).toBe("Mom");
  });

  it("only allows ARS and USD", () => {
    expect(debtSchema.safeParse({ ...valid, currency: "EUR" }).success).toBe(
      false,
    );
  });

  it("rejects blank creditors and non-positive amounts", () => {
    expect(debtSchema.safeParse({ ...valid, creditor: "   " }).success).toBe(
      false,
    );
    for (const amount of ["0", "-5", "1.123456789"])
      expect(debtSchema.safeParse({ ...valid, amount }).success).toBe(false);
  });

  it("limits note and creditor length", () => {
    expect(
      debtSchema.safeParse({ ...valid, note: "x".repeat(201) }).success,
    ).toBe(false);
    expect(
      debtSchema.safeParse({ ...valid, creditor: "x".repeat(81) }).success,
    ).toBe(false);
  });
});

describe("debtPaymentSchema", () => {
  it("requires a uuid debt id and a positive amount", () => {
    const valid = { debtId: id, date: "2025-03-10", amount: "10", note: "" };
    expect(debtPaymentSchema.safeParse(valid).success).toBe(true);
    expect(debtPaymentSchema.safeParse({ ...valid, debtId: "1" }).success).toBe(
      false,
    );
    expect(debtPaymentSchema.safeParse({ ...valid, amount: "0" }).success).toBe(
      false,
    );
  });
});
