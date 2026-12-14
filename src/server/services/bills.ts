import "server-only";
import { and, asc, between, eq, inArray, lte, sql } from "drizzle-orm";
import { addDays, daysBetween, dueDatesBetween } from "@/lib/bills/recurrence";
import { pendingThresholds } from "@/lib/bills/reminders";
import { formatMoney } from "@/lib/money";
import { getDb } from "@/server/db";
import { bill, billOccurrence, notificationLog } from "@/server/db/schema";
import { configuredChannels } from "@/server/notifications";
import { argentineHolidays } from "@/server/providers/bna";
import { nextBusinessDay } from "@/lib/salary";

export const HORIZON_DAYS = 90;
const LOOKBACK_DAYS = 31; // catch bills created shortly after their due date

type Bill = typeof bill.$inferSelect;

/** Inserts missing occurrences for one bill. Idempotent (unique bill+date). */
export async function generateForBill(b: Bill, today: string) {
  if (!b.isActive) return 0;
  let dates = dueDatesBetween(
    b,
    addDays(today, -LOOKBACK_DAYS),
    addDays(today, HORIZON_DAYS),
  );
  if (b.rollToBusinessDay && dates.length) {
    try {
      // Roll over the year boundary too: a due date can move into the next year.
      const years = [
        ...new Set(
          dates.flatMap((d) => [
            Number(d.slice(0, 4)),
            Number(d.slice(0, 4)) + 1,
          ]),
        ),
      ];
      const holidays = await argentineHolidays(years);
      dates = [...new Set(dates.map((d) => nextBusinessDay(d, holidays)))];
    } catch (error) {
      // Without the holiday calendar the date could be wrong and the unique
      // key would keep it; skip and let the next daily run retry.
      console.error("holiday calendar unavailable", error);
      return 0;
    }
  }
  if (!dates.length) return 0;
  // A cuota the user moved keeps its generated date in scheduledDate, so the
  // recurrence must not create that date again.
  const moved = await getDb()
    .select({ date: billOccurrence.scheduledDate })
    .from(billOccurrence)
    .where(
      and(
        eq(billOccurrence.billId, b.id),
        inArray(billOccurrence.scheduledDate, dates),
      ),
    );
  const skip = new Set(moved.map((m) => m.date));
  dates = dates.filter((d) => !skip.has(d));
  if (!dates.length) return 0;
  const res = await getDb()
    .insert(billOccurrence)
    .values(
      dates.map((dueDate) => ({
        userId: b.userId,
        billId: b.id,
        dueDate,
        status: dueDate <= today ? ("due" as const) : ("upcoming" as const),
      })),
    )
    .onConflictDoNothing()
    .returning({ id: billOccurrence.id });
  return res.length;
}

export async function generateForUser(userId: string, today: string) {
  const bills = await getDb()
    .select()
    .from(bill)
    .where(and(eq(bill.userId, userId), eq(bill.isActive, true)));
  for (const b of bills) await generateForBill(b, today);
}

export async function generateAll(today: string) {
  const bills = await getDb()
    .select()
    .from(bill)
    .where(eq(bill.isActive, true));
  let created = 0;
  for (const b of bills) created += await generateForBill(b, today);
  return created;
}

/** upcoming -> due once the date arrives. */
export async function markDue(today: string) {
  const res = await getDb()
    .update(billOccurrence)
    .set({ status: "due", updatedAt: new Date() })
    .where(
      and(
        eq(billOccurrence.status, "upcoming"),
        lte(billOccurrence.dueDate, today),
      ),
    )
    .returning({ id: billOccurrence.id });
  return res.length;
}

/** Drops future unpaid occurrences so a changed schedule can be regenerated. */
export async function clearFutureUnpaid(billId: string, today: string) {
  await getDb()
    .delete(billOccurrence)
    .where(
      and(
        eq(billOccurrence.billId, billId),
        inArray(billOccurrence.status, ["upcoming", "due"]),
        sql`${billOccurrence.dueDate} >= ${today}`,
      ),
    );
}

export const listBills = (userId: string) =>
  getDb()
    .select()
    .from(bill)
    .where(eq(bill.userId, userId))
    .orderBy(asc(bill.name));

export const listOccurrences = (userId: string, from: string, to: string) =>
  getDb()
    .select({
      id: billOccurrence.id,
      dueDate: billOccurrence.dueDate,
      scheduledDate: billOccurrence.scheduledDate,
      amount: billOccurrence.amount,
      status: billOccurrence.status,
      billId: bill.id,
      name: bill.name,
      currency: bill.currency,
      expectedAmount: bill.expectedAmount,
      defaultAccountId: bill.accountId,
    })
    .from(billOccurrence)
    .innerJoin(bill, eq(bill.id, billOccurrence.billId))
    .where(
      and(
        eq(billOccurrence.userId, userId),
        between(billOccurrence.dueDate, from, to),
      ),
    )
    .orderBy(asc(billOccurrence.dueDate), asc(bill.name));

export interface ReminderText {
  subject: (v: { name: string; days: number }) => string;
  body: (v: { name: string; date: string; amount: string | null }) => string;
}

/**
 * Sends due-soon reminders on every configured channel. A threshold is logged
 * per channel only after a successful send, so failures retry next run.
 */
export async function sendReminders(
  today: string,
  text: ReminderText,
  locale: string,
) {
  const channels = configuredChannels();
  if (!channels.length) return { channels: 0, sent: 0, failed: 0 };

  const rows = await getDb()
    .select({
      id: billOccurrence.id,
      dueDate: billOccurrence.dueDate,
      amount: billOccurrence.amount,
      name: bill.name,
      currency: bill.currency,
      expectedAmount: bill.expectedAmount,
      remind: bill.remindDaysBefore,
    })
    .from(billOccurrence)
    .innerJoin(bill, eq(bill.id, billOccurrence.billId))
    .where(
      and(
        inArray(billOccurrence.status, ["upcoming", "due"]),
        eq(bill.isActive, true),
        between(billOccurrence.dueDate, today, addDays(today, 60)),
      ),
    );

  const logs = rows.length
    ? await getDb()
        .select()
        .from(notificationLog)
        .where(
          inArray(
            notificationLog.billOccurrenceId,
            rows.map((r) => r.id),
          ),
        )
    : [];

  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    const days = daysBetween(today, r.dueDate);
    const value = r.amount ?? r.expectedAmount;
    const msg = {
      subject: text.subject({ name: r.name, days }),
      text: text.body({
        name: r.name,
        date: r.dueDate,
        amount: value ? formatMoney(value, r.currency, locale) : null,
      }),
    };
    for (const ch of channels) {
      const done = logs
        .filter((l) => l.billOccurrenceId === r.id && l.channel === ch.name)
        .map((l) => l.daysBefore);
      const due = pendingThresholds(days, r.remind, done);
      if (!due.length) continue;
      try {
        await ch.send(msg);
        await getDb()
          .insert(notificationLog)
          .values(
            due.map((d) => ({
              billOccurrenceId: r.id,
              channel: ch.name,
              daysBefore: d,
            })),
          )
          .onConflictDoNothing();
        sent++;
      } catch (error) {
        failed++;
        console.error(
          `reminder via ${ch.name} failed`,
          (error as Error).message,
        );
      }
    }
  }
  return { channels: channels.length, sent, failed };
}
