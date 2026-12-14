import { describe, expect, it } from "vitest";
import { updateOccurrenceSchema } from "./bill";

const id = "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11";
const ok = (v: object) =>
  updateOccurrenceSchema.safeParse({
    occurrenceId: id,
    amount: "1",
    dueDate: "2027-01-06",
    ...v,
  }).success;

describe("updateOccurrenceSchema", () => {
  it("accepts a dot or comma decimal amount", () => {
    for (const amount of ["106596.2", "106596,2", "0"])
      expect(ok({ amount })).toBe(true);
  });

  it("accepts a blank amount, which clears it", () => {
    expect(ok({ amount: "" })).toBe(true);
  });

  it("rejects negative, non-numeric and non-uuid input", () => {
    for (const amount of ["-5", "abc", "1.123456789"])
      expect(ok({ amount })).toBe(false);
    expect(ok({ occurrenceId: "x" })).toBe(false);
  });

  it("accepts real calendar dates, leap day included", () => {
    expect(ok({ dueDate: "2028-02-29" })).toBe(true);
    expect(ok({ dueDate: "2027-12-31" })).toBe(true);
  });

  it("rejects malformed and impossible dates", () => {
    for (const dueDate of [
      "",
      "6/1/2027",
      "2027-1-6",
      "2027-02-30",
      "2027-13-01",
      "2027-02-29",
    ])
      expect(ok({ dueDate })).toBe(false);
  });
});
