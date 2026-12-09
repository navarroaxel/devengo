import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  dueDatesBetween,
  isValidRrule,
  type RecurrenceSpec,
} from "./recurrence";

const spec = (o: Partial<RecurrenceSpec>): RecurrenceSpec => ({
  recurrence: "monthly",
  startDate: "2026-01-10",
  intervalMonths: 1,
  rrule: null,
  ...o,
});

describe("dueDatesBetween", () => {
  it("monthly keeps the day of month", () => {
    expect(dueDatesBetween(spec({}), "2026-02-01", "2026-04-30")).toEqual([
      "2026-02-10",
      "2026-03-10",
      "2026-04-10",
    ]);
  });

  it("clamps the 31st to month end without drifting", () => {
    expect(
      dueDatesBetween(
        spec({ startDate: "2026-01-31" }),
        "2026-01-01",
        "2026-04-30",
      ),
    ).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("never returns dates before the start date", () => {
    expect(dueDatesBetween(spec({}), "2025-06-01", "2026-02-28")).toEqual([
      "2026-01-10",
      "2026-02-10",
    ]);
  });

  it("every N months", () => {
    expect(
      dueDatesBetween(
        spec({ recurrence: "every_n_months", intervalMonths: 2 }),
        "2026-01-01",
        "2026-07-31",
      ),
    ).toEqual(["2026-01-10", "2026-03-10", "2026-05-10", "2026-07-10"]);
  });

  it("yearly, including leap day clamping", () => {
    expect(
      dueDatesBetween(
        spec({ recurrence: "yearly", startDate: "2024-02-29" }),
        "2024-01-01",
        "2026-12-31",
      ),
    ).toEqual(["2024-02-29", "2025-02-28", "2026-02-28"]);
  });

  it("custom RRULE", () => {
    expect(
      dueDatesBetween(
        spec({ recurrence: "rrule", rrule: "FREQ=WEEKLY;COUNT=3" }),
        "2026-01-01",
        "2026-12-31",
      ),
    ).toEqual(["2026-01-10", "2026-01-17", "2026-01-24"]);
  });
});

describe("helpers", () => {
  it("validates rrules", () => {
    expect(isValidRrule("FREQ=MONTHLY;BYMONTHDAY=5")).toBe(true);
    expect(isValidRrule("nonsense")).toBe(false);
  });
  it("date math", () => {
    expect(daysBetween("2026-01-01", "2026-01-06")).toBe(5);
    expect(daysBetween("2026-03-01", "2026-02-27")).toBe(-2);
    expect(addDays("2026-02-27", 3)).toBe("2026-03-02");
  });
});
