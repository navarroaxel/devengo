"use server";

import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cashAmount } from "@/lib/investments/amount";
import { businessToday } from "@/lib/dates";
import {
  instrumentSchema,
  investmentTxnSchema,
} from "@/lib/schemas/investment";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { financeAccount, instrument, investmentTxn } from "@/server/db/schema";
import {
  applyInstrumentUnitChange,
  backfillPrices,
  refreshPrices,
} from "@/server/services/investments";

const refresh = () => revalidatePath("/", "layout");
const dec = (v: string) => new Decimal(v.replace(",", ".")).toFixed();

export async function saveInstrument(id: string | null, input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = instrumentSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;

  const providerSymbols: Record<string, unknown> = {};
  if (v.yahooSymbol) providerSymbols.yahoo = v.yahooSymbol;
  if (v.coingeckoId) providerSymbols.coingecko = v.coingeckoId;
  if (v.data912Kind && v.data912Symbol)
    providerSymbols.data912 = { kind: v.data912Kind, symbol: v.data912Symbol };

  const values = {
    symbol: v.symbol,
    name: v.name,
    type: v.type,
    currency: v.currency,
    market: v.market,
    priceDivisor: v.priceDivisor,
    providerSymbols,
  };
  const db = getDb();
  try {
    if (id) {
      const [cur] = await db
        .select()
        .from(instrument)
        .where(and(eq(instrument.id, id), eq(instrument.userId, userId)));
      if (!cur) return { ok: false as const };
      // Quote unit / currency feed every stored amount: re-derive them.
      if (cur.currency !== v.currency || cur.priceDivisor !== v.priceDivisor)
        await applyInstrumentUnitChange(userId, id, v.currency, v.priceDivisor);
      await db
        .update(instrument)
        .set({ ...values, updatedAt: new Date() })
        .where(and(eq(instrument.id, id), eq(instrument.userId, userId)));
    } else {
      await db.insert(instrument).values({ ...values, userId });
    }
  } catch {
    return { ok: false as const, error: "duplicate" };
  }
  // Best-effort: load history so P&L and charts have data immediately.
  if (Object.keys(providerSymbols).length) {
    try {
      await backfillPrices(v.symbol);
    } catch {
      /* the daily cron will fill it */
    }
  }
  refresh();
  return { ok: true as const };
}

export async function deleteInstrument(id: string) {
  const session = await requireSession();
  try {
    await getDb()
      .delete(instrument)
      .where(
        and(eq(instrument.id, id), eq(instrument.userId, session.user.id)),
      );
  } catch {
    return { ok: false as const }; // still referenced by transactions
  }
  refresh();
  return { ok: true as const };
}

export async function refreshMyPrices() {
  const session = await requireSession();
  const r = await refreshPrices(businessToday(), session.user.id);
  refresh();
  return { ok: r.failed.length === 0, fetched: r.fetched };
}

export async function saveInvestmentTxn(id: string | null, input: unknown) {
  const session = await requireSession();
  const userId = session.user.id;
  const parsed = investmentTxnSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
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
  if (!account) return { ok: false as const };

  let currency = account.currency;
  let divisor = 1;
  if (v.instrumentId) {
    const [inst] = await db
      .select()
      .from(instrument)
      .where(
        and(eq(instrument.id, v.instrumentId), eq(instrument.userId, userId)),
      );
    if (!inst) return { ok: false as const };
    // Trades are valued in the instrument's own currency.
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
  try {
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
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function deleteInvestmentTxn(id: string) {
  const session = await requireSession();
  try {
    await getDb()
      .delete(investmentTxn)
      .where(
        and(
          eq(investmentTxn.id, id),
          eq(investmentTxn.userId, session.user.id),
        ),
      );
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}
