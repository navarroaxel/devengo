"use server";

import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import {
  instrumentSchema,
  investmentTxnSchema,
} from "@/lib/schemas/investment";
import { requireSession } from "@/server/auth";
import { backfillPrices, refreshPrices } from "@/server/services/investments";
import {
  deleteInstrumentRow,
  deleteInvestmentTxnRow,
  saveInstrumentRow,
  saveInvestmentTxnRow,
} from "@/server/services/investment-writes";

const refresh = () => revalidatePath("/", "layout");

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

  try {
    const saved = await saveInstrumentRow(userId, id, {
      symbol: v.symbol,
      name: v.name,
      type: v.type,
      currency: v.currency,
      market: v.market,
      priceDivisor: v.priceDivisor,
      providerSymbols,
    });
    if (saved === "missing") return { ok: false as const };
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
    await deleteInstrumentRow(session.user.id, id);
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
  const parsed = investmentTxnSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  try {
    const saved = await saveInvestmentTxnRow(session.user.id, id, parsed.data);
    if (saved === "oversold")
      return { ok: false as const, reason: "oversold" as const };
    if (saved === "failed") return { ok: false as const };
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function deleteInvestmentTxn(id: string) {
  const session = await requireSession();
  try {
    await deleteInvestmentTxnRow(session.user.id, id);
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}
