import { describe, expect, it } from "vitest";
import { setOccurrenceAmountSchema } from "./bill";

const id = "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11";

describe("setOccurrenceAmountSchema", () => {
  it("accepts a dot or comma decimal amount", () => {
    for (const amount of ["106596.2", "106596,2", "0"])
      expect(
        setOccurrenceAmountSchema.safeParse({ occurrenceId: id, amount })
          .success,
      ).toBe(true);
  });

  it("accepts a blank amount, which clears it", () => {
    expect(
      setOccurrenceAmountSchema.safeParse({ occurrenceId: id, amount: "" })
        .success,
    ).toBe(true);
  });

  it("rejects negative, non-numeric and non-uuid input", () => {
    for (const amount of ["-5", "abc", "1.123456789"])
      expect(
        setOccurrenceAmountSchema.safeParse({ occurrenceId: id, amount })
          .success,
      ).toBe(false);
    expect(
      setOccurrenceAmountSchema.safeParse({ occurrenceId: "x", amount: "1" })
        .success,
    ).toBe(false);
  });
});
