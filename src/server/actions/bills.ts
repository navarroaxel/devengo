"use server";

import { randomBytes } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { isValidRrule } from "@/lib/bills/recurrence";
import { businessToday } from "@/lib/dates";
import {
  billSchema,
  parseRemindDays,
  payOccurrenceSchema,
} from "@/lib/schemas/bill";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import {
  bill,
  billOccurrence,
  category,
  financeAccount,
  transaction,
  user,
} from "@/server/db/schema";
import { clearFutureUnpaid, generateForBill } from "@/server/services/bills";

const dec = (v: string) => new Decimal(v.replace(",", "."));
const refresh = () => revalidatePath("/", "layout");

export async function saveBill(id: string | null, input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = billSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  if (v.recurrence === "rrule" && !isValidRrule(v.rrule))
    return { ok: false as const, error: "rrule" };

  const db = getDb();
  if (v.categoryId) {
    const [c] = await db
      .select({ id: category.id })
      .from(category)
      .where(and(eq(category.id, v.categoryId), eq(category.userId, userId)));
    if (!c) return { ok: false as const };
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
      return { ok: false as const, error: "accountCurrency" };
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

  try {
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
    if (!saved) return { ok: false as const };
    // Schedule may have changed: rebuild future unpaid occurrences.
    const today = businessToday();
    await clearFutureUnpaid(saved.id, today);
    await generateForBill(saved, today);
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function deleteBill(id: string) {
  const session = await requireSession();
  try {
    await getDb()
      .delete(bill)
      .where(and(eq(bill.id, id), eq(bill.userId, session.user.id)));
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

/** Pays an occurrence: creates the expense transaction and links it. */
export async function payOccurrence(input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = payOccurrenceSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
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
  if (!occ || occ.status === "paid") return { ok: false as const };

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
    return { ok: false as const, error: "accountCurrency" };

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
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

const reopenStatus = (today: string) =>
  sql`case when ${billOccurrence.dueDate} <= ${today} then 'due'::occurrence_status else 'upcoming'::occurrence_status end`;

/** Undoes a payment (removes its transaction) or a skip. */
export async function reopenOccurrence(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  const db = getDb();
  const [occ] = await db
    .select()
    .from(billOccurrence)
    .where(and(eq(billOccurrence.id, id), eq(billOccurrence.userId, userId)));
  if (!occ || !["paid", "skipped"].includes(occ.status))
    return { ok: false as const };
  try {
    await db
      .update(billOccurrence)
      .set({
        status: reopenStatus(businessToday()),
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
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function skipOccurrence(id: string) {
  const session = await requireSession();
  const res = await getDb()
    .update(billOccurrence)
    .set({ status: "skipped", updatedAt: new Date() })
    .where(
      and(
        eq(billOccurrence.id, id),
        eq(billOccurrence.userId, session.user.id),
        sql`${billOccurrence.status} in ('upcoming','due')`,
      ),
    )
    .returning({ id: billOccurrence.id });
  refresh();
  return { ok: res.length === 1 };
}

/** Creates or rotates the secret ICS feed token. */
export async function rotateIcsToken() {
  const session = await requireSession();
  const token = randomBytes(24).toString("base64url");
  await getDb()
    .update(user)
    .set({ icsToken: token, updatedAt: new Date() })
    .where(eq(user.id, session.user.id));
  refresh();
  return { ok: true as const };
}
