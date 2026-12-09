import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { DEFAULT_DIVISOR } from "@/lib/investments/types";
import { cashAmount } from "@/lib/investments/amount";
import { brokerImportSchema } from "@/lib/schemas/investment";
import { getDb } from "@/server/db";
import {
  currency,
  financeAccount,
  importBatch,
  instrument,
  investmentTxn,
} from "@/server/db/schema";

const CHUNK = 500;

/**
 * Commits mapped broker rows. Instruments are matched by symbol; missing ones
 * are created (with the chosen defaults) or their rows skipped.
 */
export async function importBrokerRows(userId: string, input: unknown) {
  const parsed = brokerImportSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" };
  const v = parsed.data;
  const db = getDb();

  const [account] = await db
    .select()
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.id, v.accountId),
        eq(financeAccount.userId, userId),
      ),
    );
  const known = new Set(
    (await db.select({ c: currency.code }).from(currency)).map((r) => r.c),
  );
  if (!account || !known.has(v.defaultCurrency))
    return { ok: false as const, error: "invalid" };

  const byKey = new Map(
    (
      await db.select().from(instrument).where(eq(instrument.userId, userId))
    ).map((i) => [i.symbol, i]),
  );

  let created = 0;
  if (v.createMissingInstruments) {
    for (const sym of new Set(
      v.rows.map((r) => r.symbol?.toUpperCase()).filter(Boolean) as string[],
    )) {
      if (byKey.has(sym)) continue;
      const [inst] = await db
        .insert(instrument)
        .values({
          userId,
          symbol: sym,
          name: sym,
          type: v.defaultType,
          currency: v.defaultCurrency,
          market: v.defaultMarket,
          priceDivisor: DEFAULT_DIVISOR[v.defaultType] ?? 1,
        })
        .returning();
      byKey.set(sym, inst);
      created++;
    }
  }

  const [batch] = await db
    .insert(importBatch)
    .values({
      userId,
      source: v.source,
      filename: v.filename,
      rowsTotal: v.rowsTotal,
    })
    .returning({ id: importBatch.id });

  const seen = new Map<string, number>();
  let unmatched = 0;
  const values: (typeof investmentTxn.$inferInsert)[] = [];
  for (const r of v.rows) {
    const inst = r.symbol ? byKey.get(r.symbol.toUpperCase()) : undefined;
    const needsInstrument = [
      "buy",
      "sell",
      "dividend",
      "coupon",
      "amortization",
      "interest",
    ].includes(r.type);
    if (needsInstrument && !inst) {
      unmatched++;
      continue;
    }
    const divisor = inst?.priceDivisor ?? 1;
    const amount = cashAmount(r, divisor);
    const key = [
      r.date,
      r.type,
      inst?.id ?? "",
      r.quantity,
      r.price,
      r.amount,
      r.fees,
      account.id,
    ].join("|");
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    values.push({
      userId,
      accountId: account.id,
      instrumentId: inst?.id ?? null,
      date: r.date,
      type: r.type,
      quantity: r.quantity,
      price: r.price,
      fees: r.fees,
      amount: amount.toFixed(),
      currency: inst?.currency ?? account.currency,
      importBatchId: batch.id,
      externalRef:
        `${v.source}:` +
        createHash("sha256").update(`${key}|${n}`).digest("hex"),
    });
  }

  let imported = 0;
  try {
    for (let i = 0; i < values.length; i += CHUNK) {
      const res = await db
        .insert(investmentTxn)
        .values(values.slice(i, i + CHUNK))
        .onConflictDoNothing()
        .returning({ id: investmentTxn.id });
      imported += res.length;
    }
  } catch {
    await db
      .update(importBatch)
      .set({ status: "failed", rowsImported: imported, updatedAt: new Date() })
      .where(eq(importBatch.id, batch.id));
    return { ok: false as const, error: "failed", imported };
  }

  await db
    .update(importBatch)
    .set({
      rowsImported: imported,
      rowsSkipped: v.rows.length - imported,
      updatedAt: new Date(),
    })
    .where(eq(importBatch.id, batch.id));
  return {
    ok: true as const,
    imported,
    duplicates: values.length - imported,
    unmatched,
    createdInstruments: created,
  };
}
