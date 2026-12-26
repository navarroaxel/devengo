import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  lte,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Filters } from "@/lib/schemas/transaction";
import { escapeLike } from "@/lib/search";
import { getDb } from "@/server/db";
import {
  financeAccount,
  importBatch,
  transaction,
  transfer,
} from "@/server/db/schema";

export const PAGE_SIZE = 50;

function conditions(userId: string, f: Filters): SQL[] {
  const c: SQL[] = [eq(transaction.userId, userId)];
  if (f.from) c.push(gte(transaction.date, f.from));
  if (f.to) c.push(lte(transaction.date, f.to));
  if (f.accountId) c.push(eq(transaction.accountId, f.accountId));
  if (f.categoryId) c.push(eq(transaction.categoryId, f.categoryId));
  if (f.currency) c.push(eq(transaction.currency, f.currency));
  if (f.q) {
    c.push(ilike(transaction.description, `%${escapeLike(f.q)}%`));
  }
  return c;
}

const isTransfer = sql<boolean>`exists (select 1 from ${transfer} where ${transfer.fromTransactionId} = ${transaction.id} or ${transfer.toTransactionId} = ${transaction.id})`;

export async function listTransactions(userId: string, f: Filters) {
  const page = f.page ?? 1;
  const rows = await getDb()
    .select({
      id: transaction.id,
      date: transaction.date,
      accountId: transaction.accountId,
      accountName: financeAccount.name,
      categoryId: transaction.categoryId,
      amount: transaction.amount,
      currency: transaction.currency,
      description: transaction.description,
      isTransfer,
      isAdjustment: transaction.isAdjustment,
    })
    .from(transaction)
    .innerJoin(financeAccount, eq(financeAccount.id, transaction.accountId))
    .where(and(...conditions(userId, f)))
    .orderBy(desc(transaction.date), desc(transaction.createdAt))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}

/** Income/expense totals per currency for the filtered set; transfers and balance adjustments excluded. */
export async function totalsByCurrency(userId: string, f: Filters) {
  return getDb()
    .select({
      currency: transaction.currency,
      income: sql<string>`coalesce(sum(${transaction.amount}) filter (where ${transaction.amount} > 0), 0)`,
      expense: sql<string>`coalesce(-sum(${transaction.amount}) filter (where ${transaction.amount} < 0), 0)`,
    })
    .from(transaction)
    .where(
      and(
        ...conditions(userId, f),
        eq(transaction.isAdjustment, false),
        notExists(
          getDb()
            .select({ one: sql`1` })
            .from(transfer)
            .where(
              or(
                eq(transfer.fromTransactionId, transaction.id),
                eq(transfer.toTransactionId, transaction.id),
              ),
            ),
        ),
      ),
    )
    .groupBy(transaction.currency)
    .orderBy(asc(transaction.currency));
}

/** Transactions in a date range, for the monthly summary: no transfers or balance adjustments. */
export async function summaryRows(userId: string, from: string, to: string) {
  return getDb()
    .select({
      date: transaction.date,
      amount: transaction.amount,
      currency: transaction.currency,
      categoryId: transaction.categoryId,
    })
    .from(transaction)
    .where(
      and(
        eq(transaction.userId, userId),
        gte(transaction.date, from),
        lte(transaction.date, to),
        eq(transaction.isAdjustment, false),
        notExists(
          getDb()
            .select({ one: sql`1` })
            .from(transfer)
            .where(
              or(
                eq(transfer.fromTransactionId, transaction.id),
                eq(transfer.toTransactionId, transaction.id),
              ),
            ),
        ),
      ),
    );
}

export const listImportBatches = (userId: string) =>
  getDb()
    .select()
    .from(importBatch)
    .where(eq(importBatch.userId, userId))
    .orderBy(desc(importBatch.createdAt))
    .limit(50);
