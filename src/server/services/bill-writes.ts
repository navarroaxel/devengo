import "server-only";
import Decimal from "decimal.js";
import { and, eq, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import { daysBetween, MAX_OCCURRENCE_SHIFT_DAYS } from "@/lib/bills/recurrence";
import { parseRemindDays, type BillInput } from "@/lib/schemas/bill";
import { getDb } from "@/server/db";
import {
  bill,
  billOccurrence,
  category,
  financeAccount,
  notificationLog,
  transaction,
} from "@/server/db/schema";
import { clearFutureUnpaid, generateForBill } from "./bills";

const dec = (v: string) => new Decimal(v.replace(",", "."));

export type BillWriteResult =
  | { ok: true }
  | { ok: false; error?: "accountCurrency" | "dateTaken" | "outOfRange" };

// Postgres unique violation; drizzle may wrap the driver error in `cause`.
const isUniqueViolation = (e: unknown) => {
  const err = e as { code?: string; cause?: { code?: string } };
  return (err.code ?? err.cause?.code) === "23505";
};

const openStatus = (date: string, today: string) =>
  date <= today ? ("due" as const) : ("upcoming" as const);

/**
 * Creates or updates a bill, then rebuilds its future unpaid occurrences
 * (the schedule may have changed). The category and account must be the
 * user's, and the account must hold the bill's currency.
 */
export async function saveBillRow(
  userId: string,
  id: string | null,
  v: BillInput,
  today: string,
): Promise<BillWriteResult> {
  const db = getDb();
  if (v.categoryId) {
    const [c] = await db
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.id, v.categoryId), eq(category.userId, userId)));
    if (!c) return { ok: false };
  }
  if (v.accountId) {
    const [a] = await db
      .select({ currency: financeAccount.currency })
      .from(financeAccount)
      .where(
        and(
          eq(financeAccount.id, v.accountId),
          eq(financeAccount.userId, userId),
        ),
      );
    if (!a || a.currency !== v.currency)
      return { ok: false, error: "accountCurrency" };
  }

  const values = {
    name: v.name,
    categoryId: v.categoryId,
    accountId: v.accountId,
    currency: v.currency,
    expectedAmount: v.expectedAmount ? dec(v.expectedAmount).toFixed() : null,
    recurrence: v.recurrence,
    startDate: v.startDate,
    intervalMonths: v.intervalMonths,
    rrule: v.recurrence === "rrule" ? v.rrule : null,
    remindDaysBefore: parseRemindDays(v.remindDays),
    isActive: v.isActive,
    notes: v.notes || null,
  };

  let saved;
  if (id) {
    [saved] = await db
      .update(bill)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(bill.id, id), eq(bill.userId, userId)))
      .returning();
  } else {
    [saved] = await db
      .insert(bill)
      .values({ ...values, userId })
      .returning();
  }
  if (!saved) return { ok: false };
  // Regenerating wipes the future occurrences, so remember what the user set
  // on them (amount, moved due date) and put it back on the generated dates
  // that still exist.
  const kept = await db
    .select({
      dueDate: billOccurrence.dueDate,
      scheduledDate: billOccurrence.scheduledDate,
      amount: billOccurrence.amount,
    })
    .from(billOccurrence)
    .where(
      and(
        eq(billOccurrence.billId, saved.id),
        inArray(billOccurrence.status, ["upcoming", "due"]),
        gte(billOccurrence.dueDate, today),
        or(
          isNotNull(billOccurrence.amount),
          isNotNull(billOccurrence.scheduledDate),
        ),
      ),
    );
  await clearFutureUnpaid(saved.id, today);
  await generateForBill(saved, today);
  for (const k of kept) {
    const generated = k.scheduledDate ?? k.dueDate;
    const target = and(
      eq(billOccurrence.billId, saved.id),
      eq(billOccurrence.dueDate, generated),
      inArray(billOccurrence.status, ["upcoming", "due"]),
    );
    await db
      .update(billOccurrence)
      .set({ amount: k.amount, updatedAt: new Date() })
      .where(target);
    if (!k.scheduledDate) continue;
    try {
      await db
        .update(billOccurrence)
        .set({
          dueDate: k.dueDate,
          scheduledDate: generated,
          status: openStatus(k.dueDate, today),
          updatedAt: new Date(),
        })
        .where(target);
    } catch (e) {
      // Another occurrence already sits on the moved date: keep the generated one.
      if (!isUniqueViolation(e)) throw e;
    }
  }
  return { ok: true };
}

export const deleteBillRow = (userId: string, id: string) =>
  getDb()
    .delete(bill)
    .where(and(eq(bill.id, id), eq(bill.userId, userId)));

/** Pays an occurrence: creates the expense transaction and links it. */
export async function payOccurrenceRow(
  userId: string,
  v: { occurrenceId: string; accountId: string; date: string; amount: string },
): Promise<BillWriteResult> {
  const db = getDb();
  const [occ] = await db
    .select({
      id: billOccurrence.id,
      status: billOccurrence.status,
      name: bill.name,
      currency: bill.currency,
      categoryId: bill.categoryId,
    })
    .from(billOccurrence)
    .innerJoin(bill, eq(bill.id, billOccurrence.billId))
    .where(
      and(
        eq(billOccurrence.id, v.occurrenceId),
        eq(billOccurrence.userId, userId),
      ),
    );
  if (!occ || occ.status === "paid") return { ok: false };

  const [account] = await db
    .select({ id: financeAccount.id, currency: financeAccount.currency })
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.id, v.accountId),
        eq(financeAccount.userId, userId),
      ),
    );
  // The bill's currency is explicit; the paying account must match it.
  if (!account || account.currency !== occ.currency)
    return { ok: false, error: "accountCurrency" };

  const amount = dec(v.amount);
  let txId: string | undefined;
  try {
    [{ id: txId }] = await db
      .insert(transaction)
      .values({
        userId,
        date: v.date,
        accountId: account.id,
        categoryId: occ.categoryId,
        amount: amount.neg().toFixed(),
        currency: occ.currency,
        description: occ.name,
        billOccurrenceId: occ.id,
      })
      .returning({ id: transaction.id });
    await db
      .update(billOccurrence)
      .set({
        status: "paid",
        paidAt: new Date(),
        amount: amount.toFixed(),
        transactionId: txId,
        updatedAt: new Date(),
      })
      .where(eq(billOccurrence.id, occ.id));
  } catch {
    if (txId) await db.delete(transaction).where(eq(transaction.id, txId));
    return { ok: false };
  }
  return { ok: true };
}

const reopenStatus = (today: string) =>
  sql`case when ${billOccurrence.dueDate} <= ${today} then 'due'::occurrence_status else 'upcoming'::occurrence_status end`;

/** Undoes a payment (removes its transaction) or a skip. */
export async function reopenOccurrenceRow(
  userId: string,
  id: string,
  today: string,
): Promise<boolean> {
  const db = getDb();
  const [occ] = await db
    .select()
    .from(billOccurrence)
    .where(and(eq(billOccurrence.id, id), eq(billOccurrence.userId, userId)));
  if (!occ || !["paid", "skipped"].includes(occ.status)) return false;
  await db
    .update(billOccurrence)
    .set({
      status: reopenStatus(today),
      paidAt: null,
      transactionId: null,
      updatedAt: new Date(),
    })
    .where(eq(billOccurrence.id, id));
  if (occ.transactionId)
    await db
      .delete(transaction)
      .where(
        and(
          eq(transaction.id, occ.transactionId),
          eq(transaction.userId, userId),
        ),
      );
  return true;
}

/** True when an upcoming or due occurrence was skipped. */
export async function skipOccurrenceRow(
  userId: string,
  id: string,
): Promise<boolean> {
  const res = await getDb()
    .update(billOccurrence)
    .set({ status: "skipped", updatedAt: new Date() })
    .where(
      and(
        eq(billOccurrence.id, id),
        eq(billOccurrence.userId, userId),
        sql`${billOccurrence.status} in ('upcoming','due')`,
      ),
    )
    .returning({ id: billOccurrence.id });
  return res.length === 1;
}

/**
 * Edits one unpaid occurrence: its due date (a card's due day changes every
 * month) and its amount, so paying it later is prefilled. A blank amount
 * clears it, falling back to the bill's expected amount. Never touches the
 * bill's other occurrences.
 *
 * Moving the date keeps the generated one in `scheduledDate`, otherwise the
 * recurrence would create that date again on its next run.
 */
export async function updateOccurrenceRow(
  userId: string,
  v: { occurrenceId: string; amount: string; dueDate: string },
  today: string,
): Promise<BillWriteResult> {
  const db = getDb();
  const [occ] = await db
    .select({
      dueDate: billOccurrence.dueDate,
      scheduledDate: billOccurrence.scheduledDate,
    })
    .from(billOccurrence)
    .where(
      and(
        eq(billOccurrence.id, v.occurrenceId),
        eq(billOccurrence.userId, userId),
        inArray(billOccurrence.status, ["upcoming", "due"]),
      ),
    );
  if (!occ) return { ok: false };

  const generated = occ.scheduledDate ?? occ.dueDate;
  const moved = v.dueDate !== occ.dueDate;
  // Card due dates only drift a couple of weeks; the bound also keeps moved
  // installments inside the generation window.
  if (Math.abs(daysBetween(generated, v.dueDate)) > MAX_OCCURRENCE_SHIFT_DAYS)
    return { ok: false, error: "outOfRange" };
  try {
    // Repeat the ownership and unpaid predicates: a payment or skip may have
    // landed since the SELECT, and it must not be reset to due/upcoming.
    const updated = await db
      .update(billOccurrence)
      .set({
        amount: v.amount ? dec(v.amount).toFixed() : null,
        dueDate: v.dueDate,
        // Back on its generated date: nothing left to remember.
        scheduledDate: v.dueDate === generated ? null : generated,
        status: openStatus(v.dueDate, today),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(billOccurrence.id, v.occurrenceId),
          eq(billOccurrence.userId, userId),
          inArray(billOccurrence.status, ["upcoming", "due"]),
        ),
      )
      .returning({ id: billOccurrence.id });
    if (updated.length !== 1) return { ok: false };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: "dateTaken" };
    throw e;
  }
  // Reminders already sent were for the old date; let them fire again.
  if (moved)
    await db
      .delete(notificationLog)
      .where(eq(notificationLog.billOccurrenceId, v.occurrenceId));
  return { ok: true };
}
