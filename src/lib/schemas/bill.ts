import { z } from "zod";

export const RECURRENCES = [
  "monthly",
  "every_n_months",
  "yearly",
  "rrule",
] as const;

const optionalAmount = z
  .string()
  .trim()
  .regex(/^(\d+([.,]\d{1,8})?)?$/);

export const billSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    categoryId: z.string().uuid().nullable(),
    accountId: z.string().uuid().nullable(),
    currency: z.string().min(2).max(10),
    expectedAmount: optionalAmount, // "" = varies
    recurrence: z.enum(RECURRENCES),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    intervalMonths: z.number().int().min(1).max(24),
    rrule: z.string().trim().max(200),
    // "5, 1" -> reminders 5 and 1 days before
    remindDays: z
      .string()
      .trim()
      .regex(/^(\d{1,2}(\s*,\s*\d{1,2})*)?$/),
    isActive: z.boolean(),
    notes: z.string().trim().max(500),
  })
  .refine((v) => v.recurrence !== "rrule" || v.rrule.length > 0, {
    path: ["rrule"],
  });
export type BillInput = z.infer<typeof billSchema>;

export const payOccurrenceSchema = z.object({
  occurrenceId: z.string().uuid(),
  amount: z
    .string()
    .trim()
    .regex(/^\d+([.,]\d{1,8})?$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accountId: z.string().uuid(),
});
export type PayInput = z.infer<typeof payOccurrenceSchema>;

// A real calendar date: the round trip rejects 2027-02-30, and an out of
// range month makes the Date invalid, which toISOString would throw on.
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  });

// Edits one occurrence without paying it: a card's due day and statement
// amount change every month. A blank amount clears it.
export const updateOccurrenceSchema = z.object({
  occurrenceId: z.string().uuid(),
  amount: optionalAmount,
  dueDate: isoDate,
});
export type UpdateOccurrenceInput = z.infer<typeof updateOccurrenceSchema>;

/** "5, 1, 5" -> [5, 1] (unique, descending). */
export function parseRemindDays(v: string): number[] {
  const nums = v
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .map(Number);
  return [...new Set(nums)].sort((a, b) => b - a);
}
