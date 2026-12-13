import { describe, expect, it } from "vitest";
import { earnDepositSchema } from "./earn";

const id1 = "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11";
const id2 = "0f8fad5b-d9cb-469f-a165-70867728950e";

const valid = {
  name: "USDT flexible",
  accountId: id1,
  instrumentId: id2,
  principal: "1000",
  ratePct: "17.5",
  everyDays: 30,
  compound: true,
  nextPayoutDate: "2025-04-01",
  endDate: "",
  autoAccrue: false,
};

const ok = (patch: object) =>
  earnDepositSchema.safeParse({ ...valid, ...patch }).success;

describe("earnDepositSchema", () => {
  it("accepts an open-ended deposit (blank end date)", () => {
    expect(ok({})).toBe(true);
  });

  it("accepts a dated term", () => {
    expect(ok({ endDate: "2025-12-31" })).toBe(true);
    expect(ok({ endDate: "31/12/2025" })).toBe(false);
  });

  it("limits the rate to 3 integer digits and 4 decimals, and > 0", () => {
    expect(ok({ ratePct: "100" })).toBe(true);
    expect(ok({ ratePct: "17,5" })).toBe(true);
    expect(ok({ ratePct: "0.0001" })).toBe(true);
    expect(ok({ ratePct: "0" })).toBe(false);
    expect(ok({ ratePct: "1000" })).toBe(false);
    expect(ok({ ratePct: "1.12345" })).toBe(false);
    expect(ok({ ratePct: "-3" })).toBe(false);
  });

  it("bounds the payout period to whole days between 1 and 365", () => {
    expect(ok({ everyDays: 1 })).toBe(true);
    expect(ok({ everyDays: 365 })).toBe(true);
    for (const everyDays of [0, 366, 1.5, -1])
      expect(ok({ everyDays })).toBe(false);
  });

  it("requires a positive principal", () => {
    expect(ok({ principal: "0" })).toBe(false);
    expect(ok({ principal: "" })).toBe(false);
  });
});
