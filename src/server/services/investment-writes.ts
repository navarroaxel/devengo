import "server-only";
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { cashAmount } from "@/lib/investments/amount";
import type { InvestmentTxnInput } from "@/lib/schemas/investment";
import { getDb } from "@/server/db";
import { financeAccount, instrument, investmentTxn } from "@/server/db/schema";
import { applyInstrumentUnitChange } from "./investments";

const dec = (v: string) => new Decimal(v.replace(",", ".")).toFixed();

type InstrumentValues = Omit<
  typeof instrument.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/**
 * Creates or updates an instrument. "missing" when `id` is not the user's;
 * throws on a duplicate symbol, which the caller reports.
 */
export async function saveInstrumentRow(
  userId: string,
  id: string | null,
  values: InstrumentValues,
): Promise<"ok" | "missing"> {
  const db = getDb();
  if (!id) {
    await db.insert(instrument).values({ ...values, userId });
    return "ok";
  }
  const [cur] = await db
    .select()
    .from(instrument)
    .where(and(eq(instrument.id, id), eq(instrument.userId, userId)));
  if (!cur) return "missing";
  // Quote unit / currency feed every stored amount: re-derive them.
  if (
    cur.currency !== values.currency ||
    cur.priceDivisor !== values.priceDivisor
  )
    await applyInstrumentUnitChange(
      userId,
      id,
      values.currency,
      values.priceDivisor ?? 1,
    );
  await db
    .update(instrument)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(instrument.id, id), eq(instrument.userId, userId)));
  return "ok";
}

/** Throws while transactions still reference the instrument. */
export const deleteInstrumentRow = (userId: string, id: string) =>
  getDb()
    .delete(instrument)
    .where(and(eq(instrument.id, id), eq(instrument.userId, userId)));

/**
 * Creates or updates an investment transaction. False when the account or
 * instrument is not the user's. Trades are valued in the instrument's own
 * currency; a buy can add the deposit that funded it.
 */
export async function saveInvestmentTxnRow(
  userId: string,
  id: string | null,
  v: InvestmentTxnInput,
): Promise<boolean> {
  const db = getDb();
  const [account] = await db
    .select({ currency: financeAccount.currency })
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.id, v.accountId),
        eq(financeAccount.userId, userId),
      ),
    );
  if (!account) return false;

  let currency = account.currency;
  let divisor = 1;
  if (v.instrumentId) {
    const [inst] = await db
      .select()
      .from(instrument)
      .where(
        and(eq(instrument.id, v.instrumentId), eq(instrument.userId, userId)),
      );
    if (!inst) return false;
    currency = inst.currency;
    divisor = inst.priceDivisor;
  }

  const isTrade = v.type === "buy" || v.type === "sell";
  const hasQuantity = isTrade || v.type === "interest";
  const amount = cashAmount(
    {
      type: v.type,
      quantity: v.quantity,
      price: v.price,
      fees: v.fees,
      amount: v.amount,
    },
    divisor,
  );
  const values = {
    accountId: v.accountId,
    instrumentId: v.instrumentId,
    date: v.date,
    type: v.type,
    quantity: hasQuantity ? dec(v.quantity) : null,
    price: isTrade ? dec(v.price) : null,
    fees: v.fees ? dec(v.fees) : "0",
    amount: amount.toFixed(),
    currency,
  };
  if (id) {
    await db
      .update(investmentTxn)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(investmentTxn.id, id), eq(investmentTxn.userId, userId)));
  } else {
    await db.insert(investmentTxn).values({ ...values, userId });
    if (v.type === "buy" && v.fundWithDeposit) {
      // Money came from outside the tracked accounts: deposit what the buy cost.
      await db.insert(investmentTxn).values({
        userId,
        accountId: v.accountId,
        instrumentId: null,
        date: v.date,
        type: "deposit",
        fees: "0",
        amount: amount.neg().toFixed(),
        currency,
      });
    }
  }
  return true;
}

export const deleteInvestmentTxnRow = (userId: string, id: string) =>
  getDb()
    .delete(investmentTxn)
    .where(and(eq(investmentTxn.id, id), eq(investmentTxn.userId, userId)));
