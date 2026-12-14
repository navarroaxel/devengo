import { describe, expect, it } from "vitest";
import { loanPaymentSchema, loanSchema } from "./loan";

const id = "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11";

describe("loanSchema", () => {
  const valid = {
    counterparty: "  Mom ",
    currency: "USD",
    principal: "1500,50",
    date: "2025-03-10",
    notes: "",
  };

  it("accepts a valid loan and trims the counterparty", () => {
    const r = loanSchema.parse(valid);
    expect(r.counterparty).toBe("Mom");
  });

  it("defaults to a borrowed loan and accepts lent", () => {
    expect(loanSchema.parse(valid).direction).toBe("borrowed");
    expect(loanSchema.parse({ ...valid, direction: "lent" }).direction).toBe(
      "lent",
    );
    expect(loanSchema.safeParse({ ...valid, direction: "x" }).success).toBe(
      false,
    );
  });

  it("only allows ARS and USD", () => {
    expect(loanSchema.safeParse({ ...valid, currency: "EUR" }).success).toBe(
      false,
    );
  });

  it("rejects blank counterpartys and non-positive amounts", () => {
    expect(
      loanSchema.safeParse({ ...valid, counterparty: "   " }).success,
    ).toBe(false);
    for (const amount of ["0", "-5", "1.123456789"])
      expect(
        loanSchema.safeParse({ ...valid, principal: amount }).success,
      ).toBe(false);
  });

  it("limits notes and counterparty length", () => {
    expect(
      loanSchema.safeParse({ ...valid, notes: "x".repeat(201) }).success,
    ).toBe(false);
    expect(
      loanSchema.safeParse({ ...valid, counterparty: "x".repeat(81) }).success,
    ).toBe(false);
  });
});

describe("loanPaymentSchema", () => {
  it("requires a uuid loan id and a positive amount", () => {
    const valid = { loanId: id, date: "2025-03-10", amount: "10", notes: "" };
    expect(loanPaymentSchema.safeParse(valid).success).toBe(true);
    expect(loanPaymentSchema.safeParse({ ...valid, loanId: "1" }).success).toBe(
      false,
    );
    expect(loanPaymentSchema.safeParse({ ...valid, amount: "0" }).success).toBe(
      false,
    );
  });
});
