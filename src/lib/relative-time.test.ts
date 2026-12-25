import { describe, expect, it } from "vitest";
import { age } from "./relative-time";

const MIN = 60_000;

describe("age", () => {
  it("is null under a minute, and for a clock that is behind", () => {
    expect(age(0)).toBeNull();
    expect(age(MIN - 1)).toBeNull();
    expect(age(-5 * MIN)).toBeNull();
  });

  it("counts whole minutes up to an hour", () => {
    expect(age(MIN)).toEqual({ value: 1, unit: "minute" });
    expect(age(3 * MIN + 59_000)).toEqual({ value: 3, unit: "minute" });
    expect(age(59 * MIN)).toEqual({ value: 59, unit: "minute" });
  });

  it("counts whole hours up to a day, then days", () => {
    expect(age(60 * MIN)).toEqual({ value: 1, unit: "hour" });
    expect(age(23 * 60 * MIN + 59 * MIN)).toEqual({ value: 23, unit: "hour" });
    expect(age(24 * 60 * MIN)).toEqual({ value: 1, unit: "day" });
    expect(age(3 * 24 * 60 * MIN)).toEqual({ value: 3, unit: "day" });
  });
});
