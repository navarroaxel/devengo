import { describe, expect, it } from "vitest";
import { balanceAdjustSchema } from "./balance";

const id = "3b9b0762-9783-4e8f-8bbb-a838e1f93d0b";
const ok = (o: object) =>
  balanceAdjustSchema.safeParse({
    accountId: id,
    currency: "ARS",
    calculated: "10",
    actual: "5",
    ...o,
  }).success;

describe("balanceAdjustSchema", () => {
  it("takes plain and comma decimals", () => {
    expect(ok({ actual: "1234.5" })).toBe(true);
    expect(ok({ actual: "1234,5" })).toBe(true);
    expect(ok({ actual: "0" })).toBe(true);
  });

  it("allows a recorded balance below zero but not a real one", () => {
    expect(ok({ calculated: "-20" })).toBe(true);
    expect(ok({ actual: "-1" })).toBe(false);
  });

  it("rejects text, empty values and more than eight decimals", () => {
    expect(ok({ actual: "abc" })).toBe(false);
    expect(ok({ actual: "" })).toBe(false);
    expect(ok({ actual: "1.123456789" })).toBe(false);
  });

  it("needs an account id and the currency that was shown", () => {
    expect(ok({ accountId: "nope" })).toBe(false);
    expect(ok({ currency: undefined })).toBe(false);
  });
});
