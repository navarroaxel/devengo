"use server";

import Decimal from "decimal.js";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { transactionSchema, transferSchema } from "@/lib/schemas/transaction";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import {
  billOccurrence,
  category,
  financeAccount,
  transaction,
  transfer,
} from "@/server/db/schema";

const toDecimal = (v: string) => new Decimal(v.replace(",", "."));

async function ownedAccounts(userId: string, ids: string[]) {
  const rows = await getDb()
    .select({ id: financeAccount.id, currency: financeAccount.currency })
    .from(financeAccount)
    .where(
      and(eq(financeAccount.userId, userId), inArray(financeAccount.id, ids)),
    );
  return new Map(rows.map((r) => [r.id, r.currency]));
}

async function ownsCategory(userId: string, id: string) {
  const [row] = await getDb()
    .select({ id: category.id })
    .from(category)
    .where(and(eq(category.id, id), eq(category.userId, userId)));
  return !!row;
}

const isTransferTx = async (id: string) => {
  const [row] = await getDb()
    .select({ id: transfer.id })
    .from(transfer)
    .where(
      or(eq(transfer.fromTransactionId, id), eq(transfer.toTransactionId, id)),
    );
  return !!row;
};

export async function saveTransaction(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = transactionSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  const userId = session.user.id;

  const accounts = await ownedAccounts(userId, [v.accountId]);
  const currency = accounts.get(v.accountId);
  if (!currency) return { ok: false as const };
  if (v.categoryId && !(await ownsCategory(userId, v.categoryId)))
    return { ok: false as const };
  if (id && (await isTransferTx(id))) return { ok: false as const };

  const amount = toDecimal(v.amount);
  const values = {
    date: v.date,
    accountId: v.accountId,
    categoryId: v.categoryId,
    amount: (v.type === "expense" ? amount.neg() : amount).toFixed(),
    currency, // always the account's currency: no implicit currency
    description: v.description,
  };

  try {
    const db = getDb();
    if (id) {
      await db
        .update(transaction)
        .set({ ...values, updatedAt: new Date() })
        .where(and(eq(transaction.id, id), eq(transaction.userId, userId)));
    } else {
      await db.insert(transaction).values({ ...values, userId });
    }
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Deleting either leg of a transfer deletes both. */
export async function deleteTransaction(id: string) {
  const session = await requireSession();
  const userId = session.user.id;
  const db = getDb();
  try {
    const [link] = await db
      .select()
      .from(transfer)
      .where(
        and(
          eq(transfer.userId, userId),
          or(
            eq(transfer.fromTransactionId, id),
            eq(transfer.toTransactionId, id),
          ),
        ),
      );
    const ids = link ? [link.fromTransactionId, link.toTransactionId] : [id];
    // A deleted bill payment reopens its occurrence instead of staying "paid".
    await db
      .update(billOccurrence)
      .set({
        status: sql`case when ${billOccurrence.dueDate} <= ${businessToday()} then 'due'::occurrence_status else 'upcoming'::occurrence_status end`,
        paidAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(billOccurrence.userId, userId),
          eq(billOccurrence.status, "paid"),
          inArray(billOccurrence.transactionId, ids),
        ),
      );
    await db
      .delete(transaction)
      .where(and(eq(transaction.userId, userId), inArray(transaction.id, ids)));
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function createTransfer(input: unknown) {
  const session = await requireSession();
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  const userId = session.user.id;

  const accounts = await ownedAccounts(userId, [
    v.fromAccountId,
    v.toAccountId,
  ]);
  const fromCur = accounts.get(v.fromAccountId);
  const toCur = accounts.get(v.toAccountId);
  if (!fromCur || !toCur) return { ok: false as const };

  const db = getDb();
  // One multi-row insert is atomic; the link row follows (best-effort cleanup).
  const [out, inn] = await db
    .insert(transaction)
    .values([
      {
        userId,
        date: v.date,
        accountId: v.fromAccountId,
        amount: toDecimal(v.amountOut).neg().toFixed(),
        currency: fromCur,
        description: v.description,
      },
      {
        userId,
        date: v.date,
        accountId: v.toAccountId,
        amount: toDecimal(v.amountIn).toFixed(),
        currency: toCur,
        description: v.description,
      },
    ])
    .returning({ id: transaction.id });
  try {
    await db
      .insert(transfer)
      .values({ userId, fromTransactionId: out.id, toTransactionId: inn.id });
  } catch {
    await db
      .delete(transaction)
      .where(inArray(transaction.id, [out.id, inn.id]));
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}
