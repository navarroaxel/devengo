import { RRule } from "rrule";

export type RecurrenceType = "monthly" | "every_n_months" | "yearly" | "rrule";

export interface RecurrenceSpec {
  recurrence: RecurrenceType;
  startDate: string; // first due date, yyyy-MM-dd
  intervalMonths: number;
  rrule: string | null;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Day-of-month clamped to the month's length (31st -> 28th/29th/30th). */
function clampedDate(year: number, month0: number, day: number): string {
  const last = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  return `${year}-${pad(month0 + 1)}-${pad(Math.min(day, last))}`;
}

/** Validates an RRULE body such as "FREQ=MONTHLY;BYMONTHDAY=10". */
export function isValidRrule(rule: string): boolean {
  try {
    RRule.fromString(`RRULE:${rule.replace(/^RRULE:/i, "")}`);
    return true;
  } catch {
    return false;
  }
}

/** All due dates (yyyy-MM-dd) within [from, to], both inclusive. */
export function dueDatesBetween(
  spec: RecurrenceSpec,
  from: string,
  to: string,
): string[] {
  const out: string[] = [];
  const [sy, sm, sd] = spec.startDate.split("-").map(Number);

  if (spec.recurrence === "rrule") {
    if (!spec.rrule) return out;
    const parsed = RRule.parseString(spec.rrule.replace(/^RRULE:/i, ""));
    const rule = new RRule({
      ...parsed,
      dtstart: new Date(Date.UTC(sy, sm - 1, sd)),
    });
    const lo = new Date(`${from}T00:00:00Z`);
    const hi = new Date(`${to}T00:00:00Z`);
    return rule.between(lo, hi, true).map((d) => d.toISOString().slice(0, 10));
  }

  const step =
    spec.recurrence === "yearly"
      ? 12
      : spec.recurrence === "every_n_months"
        ? Math.max(1, spec.intervalMonths)
        : 1;

  // Month index counted from the start month; stop once past `to`.
  for (let k = 0; k < 2000; k++) {
    const total = sm - 1 + k * step;
    const d = clampedDate(sy + Math.floor(total / 12), total % 12, sd);
    if (d > to) break;
    if (d >= from && d >= spec.startDate) out.push(d);
  }
  return out;
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const t = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(to) - t(from)) / 86_400_000);
}

/**
 * How far (days, either way) one installment may move from its generated date.
 * Card due dates drift about two weeks. 13 keeps the ranges of consecutive
 * monthly installments (>= 28 days apart) disjoint, so moves never cross.
 */
export const MAX_OCCURRENCE_SHIFT_DAYS = 13;

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
