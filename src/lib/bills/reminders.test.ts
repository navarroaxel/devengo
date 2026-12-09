import { describe, expect, it } from "vitest";
import { pendingThresholds } from "./reminders";

describe("pendingThresholds", () => {
  it("fires on the exact day", () => {
    expect(pendingThresholds(5, [5, 1], [])).toEqual([5]);
    expect(pendingThresholds(1, [5, 1], [5])).toEqual([1]);
  });
  it("does nothing before the first threshold", () => {
    expect(pendingThresholds(9, [5, 1], [])).toEqual([]);
  });
  it("is idempotent once logged", () => {
    expect(pendingThresholds(5, [5, 1], [5])).toEqual([]);
  });
  it("catches up after a missed day", () => {
    expect(pendingThresholds(0, [5, 1], [])).toEqual([5, 1]);
  });
  it("ignores overdue", () => {
    expect(pendingThresholds(-1, [5, 1], [])).toEqual([]);
  });
});
