import { describe, expect, it } from "vitest";
import { accountSchema } from "./account";
import { categorySchema } from "./category";

describe("accountSchema", () => {
  const valid = {
    name: " Galicia ",
    type: "bank",
    currency: "ARS",
    isActive: true,
  };

  it("trims the name and keeps institution optional", () => {
    expect(accountSchema.parse(valid).name).toBe("Galicia");
  });

  it("rejects blank names and unknown account types", () => {
    expect(accountSchema.safeParse({ ...valid, name: "  " }).success).toBe(
      false,
    );
    expect(accountSchema.safeParse({ ...valid, type: "savings" }).success).toBe(
      false,
    );
  });

  it("accepts crypto-style currency codes up to 10 chars but not 1 or 11", () => {
    expect(
      accountSchema.safeParse({ ...valid, currency: "USDT" }).success,
    ).toBe(true);
    expect(accountSchema.safeParse({ ...valid, currency: "A" }).success).toBe(
      false,
    );
    expect(
      accountSchema.safeParse({ ...valid, currency: "A".repeat(11) }).success,
    ).toBe(false);
  });
});

describe("categorySchema", () => {
  const valid = {
    nameEn: "Food",
    nameEs: "Comida",
    kind: "expense",
    parentId: null,
    color: "#a1B2c3",
    isInvestment: false,
  };

  it("accepts a valid category with a null colour", () => {
    expect(categorySchema.safeParse(valid).success).toBe(true);
    expect(categorySchema.safeParse({ ...valid, color: null }).success).toBe(
      true,
    );
  });

  it("requires full 6-digit hex colours", () => {
    for (const color of ["#fff", "a1b2c3", "#a1b2c", "#gggggg"])
      expect(categorySchema.safeParse({ ...valid, color }).success).toBe(false);
  });

  it("requires both language names", () => {
    expect(categorySchema.safeParse({ ...valid, nameEs: " " }).success).toBe(
      false,
    );
  });
});
