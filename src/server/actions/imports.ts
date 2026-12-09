"use server";

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { importInputSchema } from "@/lib/schemas/import";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import {
  category,
  currency,
  financeAccount,
  importBatch,
  investmentTxn,
  transaction,
} from "@/server/db/schema";

const CHUNK = 500;

export async function commitSheetImport(input: unknown) {
  const session = await requireSession();
  const parsed = importInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" };
  const v = parsed.data;
  const userId = session.user.id;
  const db = getDb();

  const accounts = await db
    .select()
    .from(financeAccount)
    .where(eq(financeAccount.userId, userId));
  const defaultAccount = accounts.find((a) => a.id === v.defaultAccountId);
  if (!defaultAccount) return { ok: false as const, error: "invalid" };
  const accountByName = new Map(accounts.map((a) => [a.name.toLowerCase(), a]));

  const currencies = new Set(
    (await db.select({ code: currency.code }).from(currency)).map(
      (c) => c.code,
    ),
  );

  // Resolve categories by name in either language; optionally create missing.
  const cats = await db
    .select()
    .from(category)
    .where(eq(category.userId, userId));
  const catByName = new Map<string, string>();
  for (const c of cats) {
    catByName.set(c.nameEn.toLowerCase(), c.id);
    catByName.set(c.nameEs.toLowerCase(), c.id);
  }
  if (v.createMissingCategories) {
    const missing = new Map<string, "expense" | "income">();
    for (const r of v.rows) {
      const key = r.categoryName?.toLowerCase();
      if (key && !catByName.has(key) && !missing.has(key))
        missing.set(key, r.amount.startsWith("-") ? "expense" : "income");
    }
    for (const [key, kind] of missing) {
      const name = v.rows.find(
        (r) => r.categoryName?.toLowerCase() === key,
      )!.categoryName!;
      const [c] = await db
        .insert(category)
        .values({ userId, nameEn: name, nameEs: name, kind })
        .returning({ id: category.id });
      catByName.set(key, c.id);
    }
  }

  const [batch] = await db
    .insert(importBatch)
    .values({
      userId,
      source: "sheet",
      filename: v.filename,
      rowsTotal: v.rowsTotal,
    })
    .returning({ id: importBatch.id });

  // external_ref: hash of the row; identical rows in one file get an index so
  // genuine duplicates survive, while re-importing the same file dedups.
  const seen = new Map<string, number>();
  const values = v.rows.map((r) => {
    const account =
      (r.accountName && accountByName.get(r.accountName.toLowerCase())) ||
      defaultAccount;
    const cur =
      r.currency && currencies.has(r.currency) ? r.currency : account.currency;
    const key = [r.date, r.amount, cur, r.description, account.id].join("|");
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return {
      userId,
      date: r.date,
      accountId: account.id,
      categoryId: r.categoryName
        ? (catByName.get(r.categoryName.toLowerCase()) ?? null)
        : null,
      amount: r.amount,
      currency: cur,
      description: r.description,
      importBatchId: batch.id,
      externalRef:
        "sheet:" + createHash("sha256").update(`${key}|${n}`).digest("hex"),
    };
  });

  let imported = 0;
  try {
    for (let i = 0; i < values.length; i += CHUNK) {
      const res = await db
        .insert(transaction)
        .values(values.slice(i, i + CHUNK))
        .onConflictDoNothing()
        .returning({ id: transaction.id });
      imported += res.length;
    }
  } catch {
    await db
      .update(importBatch)
      .set({ status: "failed", rowsImported: imported, updatedAt: new Date() })
      .where(eq(importBatch.id, batch.id));
    revalidatePath("/", "layout");
    return { ok: false as const, error: "failed", imported };
  }

  await db
    .update(importBatch)
    .set({
      rowsImported: imported,
      rowsSkipped: values.length - imported,
      updatedAt: new Date(),
    })
    .where(eq(importBatch.id, batch.id));
  revalidatePath("/", "layout");
  return {
    ok: true as const,
    imported,
    skipped: values.length - imported,
  };
}

/** Removes every transaction a batch created and marks it undone. */
export async function undoImport(batchId: string) {
  const session = await requireSession();
  const userId = session.user.id;
  const db = getDb();
  const [batch] = await db
    .select()
    .from(importBatch)
    .where(and(eq(importBatch.id, batchId), eq(importBatch.userId, userId)));
  if (!batch || batch.status === "undone") return { ok: false as const };

  // A batch holds either cash transactions (sheet) or investment rows (broker).
  await db
    .delete(transaction)
    .where(
      and(
        eq(transaction.userId, userId),
        eq(transaction.importBatchId, batchId),
      ),
    );
  await db
    .delete(investmentTxn)
    .where(
      and(
        eq(investmentTxn.userId, userId),
        eq(investmentTxn.importBatchId, batchId),
      ),
    );
  await db
    .update(importBatch)
    .set({ status: "undone", updatedAt: new Date() })
    .where(eq(importBatch.id, batchId));
  revalidatePath("/", "layout");
  return { ok: true as const };
}
