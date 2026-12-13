import "server-only";
import Decimal from "decimal.js";
import { and, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { parseRemindDays, type BillInput } from "@/lib/schemas/bill";
import { getDb } from "@/server/db";
import {
  bill,
  billOccurrence,
  category,
  financeAccount,
  transaction,
} from "@/server/db/schema";
import { clearFutureUnpaid, generateForBill } from "./bills";

const dec = (v: string) => new Decimal(v.replace(",", "."));

export type BillWriteResult =
  { ok: true } | { ok: false; error?: "accountCurrency" };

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
  // Regenerating wipes the future occurrences, so remember the amounts the
  // user set on them and put them back on the dates that still exist.
  const kept = await db
    .select({ dueDate: billOccurrence.dueDate, amount: billOccurrence.amount })
    .from(billOccurrence)
    .where(
      and(
        eq(billOccurrence.billId, saved.id),
        inArray(billOccurrence.status, ["upcoming", "due"]),
        gte(billOccurrence.dueDate, today),
        isNotNull(billOccurrence.amount),
      ),
    );
  await clearFutureUnpaid(saved.id, today);
  await generateForBill(saved, today);
  for (const k of kept)
    await db
      .update(billOccurrence)
      .set({ amount: k.amount, updatedAt: new Date() })
      .where(
        and(
          eq(billOccurrence.billId, saved.id),
          eq(billOccurrence.dueDate, k.dueDate),
          inArray(billOccurrence.status, ["upcoming", "due"]),
        ),
      );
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
 * Stores the amount of a single unpaid occurrence (e.g. this month's card
 * statement) so paying it later is prefilled. Blank clears it, falling back
 * to the bill's expected amount. Never touches the bill's other occurrences.
 */
export async function setOccurrenceAmountRow(
  userId: string,
  v: { occurrenceId: string; amount: string },
): Promise<boolean> {
  const res = await getDb()
    .update(billOccurrence)
    .set({
      amount: v.amount ? dec(v.amount).toFixed() : null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(billOccurrence.id, v.occurrenceId),
        eq(billOccurrence.userId, userId),
        sql`${billOccurrence.status} in ('upcoming','due')`,
      ),
    )
    .returning({ id: billOccurrence.id });
  return res.length === 1;
}
