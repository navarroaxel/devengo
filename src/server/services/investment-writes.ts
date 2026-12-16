import "server-only";
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { sellOversells } from "@/lib/investments/oversell";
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

const optionColumns = {
  id: instrument.id,
  symbol: instrument.symbol,
  name: instrument.name,
  currency: instrument.currency,
  priceDivisor: instrument.priceDivisor,
};

async function findOrInsert(
  userId: string,
  symbol: string,
  values: Omit<InstrumentValues, "symbol">,
) {
  const db = getDb();
  const find = async () =>
    (
      await db
        .select(optionColumns)
        .from(instrument)
        .where(
          and(eq(instrument.userId, userId), eq(instrument.symbol, symbol)),
        )
    )[0];
  const found = await find();
  if (found) return { ...found, created: false };
  // Two requests for the same ticker can both miss the lookup; the loser's
  // insert is a no-op and it takes the winner's row.
  const [created] = await db
    .insert(instrument)
    .values({ ...values, symbol, userId })
    .onConflictDoNothing()
    .returning(optionColumns);
  return created
    ? { ...created, created: true }
    : { ...(await find()), created: false };
}

/**
 * A CEDEAR as the app names them: "RSP.AR", priced from data912 under the bare
 * ticker. Returns the existing one when the user already has it.
 */
export const findOrCreateCedear = (
  userId: string,
  base: string,
  name: string | undefined,
) =>
  findOrInsert(userId, `${base}.AR`, {
    name: `${name ?? base} (CEDEAR)`,
    type: "cedear",
    currency: "ARS",
    market: "BCBA",
    priceDivisor: 1,
    providerSymbols: { data912: { kind: "cedears", symbol: base } },
  });

/** The foreign security a CEDEAR tracks, priced in its own currency by Yahoo. */
export const findOrCreateUnderlying = (
  userId: string,
  base: string,
  profile: {
    name: string;
    type: "stock" | "etf";
    market: string;
    currency: string;
  },
) =>
  findOrInsert(userId, base, {
    name: profile.name,
    type: profile.type,
    currency: profile.currency,
    market: profile.market,
    priceDivisor: 1,
    providerSymbols: { yahoo: base },
  });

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
): Promise<SaveResult> {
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
  if (!account) return "failed";

  let currency = account.currency;
  let divisor = 1;
  if (v.instrumentId) {
    const [inst] = await db
      .select()
      .from(instrument)
      .where(
        and(eq(instrument.id, v.instrumentId), eq(instrument.userId, userId)),
      );
    if (!inst) return "failed";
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
    const [row] = await db
      .insert(investmentTxn)
      .values({ ...values, userId })
      .returning({ id: investmentTxn.id });
    if (v.type === "sell" && v.instrumentId) {
      try {
        if (
          await backOutIfOversold(
            userId,
            row.id,
            v.accountId,
            v.instrumentId,
            divisor,
          )
        )
          return "oversold";
      } catch (e) {
        // The sale is already stored. If it can't be validated it can't be
        // trusted either, so take it back (twice) before reporting failure.
        await discardSale(userId, row.id).catch(() =>
          discardSale(userId, row.id),
        );
        throw e;
      }
    }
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
  return "saved";
}

export type SaveResult = "saved" | "failed" | "oversold";

/**
 * Checks a sale after inserting it and deletes it if it sold more than was
 * held. The Neon HTTP driver has no interactive transactions, so checking
 * first and inserting second would let two tabs both pass. Checking after
 * the insert means that of two racing sales the later reader sees both and
 * backs out; if both see both, both back out and the user retries. A sale
 * can never stay stored that the position cannot cover. Not a transaction:
 * if the check or the delete itself fails the sale is discarded on a retry,
 * and only a database outage at that exact moment can leave it behind.
 */
async function backOutIfOversold(
  userId: string,
  id: string,
  accountId: string,
  instrumentId: string,
  divisor: number,
): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .select({
      id: investmentTxn.id,
      date: investmentTxn.date,
      type: investmentTxn.type,
      quantity: investmentTxn.quantity,
      price: investmentTxn.price,
      fees: investmentTxn.fees,
      amount: investmentTxn.amount,
    })
    .from(investmentTxn)
    .where(
      and(
        eq(investmentTxn.userId, userId),
        eq(investmentTxn.accountId, accountId),
        eq(investmentTxn.instrumentId, instrumentId),
      ),
    );
  const sale = rows.find((r) => r.id === id);
  if (!sale) return false;
  const others = rows.filter((r) => r.id !== id);
  if (!sellOversells(others, sale, divisor)) return false;
  await discardSale(userId, id);
  return true;
}

const discardSale = (userId: string, id: string) =>
  getDb()
    .delete(investmentTxn)
    .where(and(eq(investmentTxn.id, id), eq(investmentTxn.userId, userId)));

export const deleteInvestmentTxnRow = (userId: string, id: string) =>
  getDb()
    .delete(investmentTxn)
    .where(and(eq(investmentTxn.id, id), eq(investmentTxn.userId, userId)));
