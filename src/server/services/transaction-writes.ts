import "server-only";
import Decimal from "decimal.js";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  billOccurrence,
  category,
  financeAccount,
  transaction,
  transfer,
} from "@/server/db/schema";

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

/** A balance adjustment is undone by deleting it, never edited into an income or expense. */
const isAdjustmentTx = async (userId: string, id: string) => {
  const [row] = await getDb()
    .select({ id: transaction.id })
    .from(transaction)
    .where(
      and(
        eq(transaction.id, id),
        eq(transaction.userId, userId),
        eq(transaction.isAdjustment, true),
      ),
    );
  return !!row;
};

export interface TransactionInput {
  date: string;
  accountId: string;
  categoryId: string | null;
  /** Signed: negative for an expense. */
  amount: Decimal;
  description: string;
}

/**
 * Creates or updates a transaction in the account's own currency. False when
 * the account or category is not the user's, or the row is half a transfer or
 * a balance adjustment.
 */
export async function saveTransactionRow(
  userId: string,
  id: string | null,
  v: TransactionInput,
): Promise<boolean> {
  const currency = (await ownedAccounts(userId, [v.accountId])).get(
    v.accountId,
  );
  if (!currency) return false;
  if (v.categoryId && !(await ownsCategory(userId, v.categoryId))) return false;
  if (id && (await isTransferTx(id))) return false;
  if (id && (await isAdjustmentTx(userId, id))) return false;

  const values = {
    date: v.date,
    accountId: v.accountId,
    categoryId: v.categoryId,
    amount: v.amount.toFixed(),
    currency, // always the account's currency: no implicit currency
    description: v.description,
  };
  const db = getDb();
  if (id) {
    await db
      .update(transaction)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(transaction.id, id), eq(transaction.userId, userId)));
  } else {
    await db.insert(transaction).values({ ...values, userId });
  }
  return true;
}

/** Deleting either leg of a transfer deletes both. */
export async function deleteTransactionRows(
  userId: string,
  id: string,
  today: string,
) {
  const db = getDb();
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
      status: sql`case when ${billOccurrence.dueDate} <= ${today} then 'due'::occurrence_status else 'upcoming'::occurrence_status end`,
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
}

export interface TransferInput {
  date: string;
  fromAccountId: string;
  toAccountId: string;
  amountOut: Decimal;
  amountIn: Decimal;
  description: string;
}

/** Creates both legs and the link; false when an account is not the user's. */
export async function createTransferRows(
  userId: string,
  v: TransferInput,
): Promise<boolean> {
  const accounts = await ownedAccounts(userId, [
    v.fromAccountId,
    v.toAccountId,
  ]);
  const fromCur = accounts.get(v.fromAccountId);
  const toCur = accounts.get(v.toAccountId);
  if (!fromCur || !toCur) return false;

  const db = getDb();
  // One multi-row insert is atomic; the link row follows (best-effort cleanup).
  const [out, inn] = await db
    .insert(transaction)
    .values([
      {
        userId,
        date: v.date,
        accountId: v.fromAccountId,
        amount: v.amountOut.neg().toFixed(),
        currency: fromCur,
        description: v.description,
      },
      {
        userId,
        date: v.date,
        accountId: v.toAccountId,
        amount: v.amountIn.toFixed(),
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
    return false;
  }
  return true;
}

/**
 * Renames both legs of a transfer. The description moves no money, so the pair
 * stays consistent; amounts, dates and accounts are not editable on purpose.
 * One UPDATE, so both legs change together or not at all. False when the row is
 * not the user's or is not part of a transfer.
 */
export async function updateTransferDescription(
  userId: string,
  id: string,
  description: string,
): Promise<boolean> {
  const db = getDb();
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
  if (!link) return false;
  const updated = await db
    .update(transaction)
    .set({ description, updatedAt: new Date() })
    .where(
      and(
        eq(transaction.userId, userId),
        inArray(transaction.id, [link.fromTransactionId, link.toTransactionId]),
      ),
    )
    .returning({ id: transaction.id });
  // Another tab may have deleted the transfer after the lookup: say so.
  return updated.length > 0;
}
