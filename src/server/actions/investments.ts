"use server";

import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import {
  cedearTickerSchema,
  instrumentSchema,
  investmentTxnSchema,
} from "@/lib/schemas/investment";
import { requireSession } from "@/server/auth";
import { liveSymbols } from "@/server/providers/data912";
import { yahooProfile } from "@/server/providers/yahoo";
import { backfillPrices, refreshPrices } from "@/server/services/investments";
import {
  deleteInstrumentRow,
  deleteInvestmentTxnRow,
  findOrCreateCedear,
  findOrCreateUnderlying,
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
  if (v.fciName) providerSymbols.fci = v.fciName;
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

/**
 * Adds a CEDEAR from the transaction form's search. The ticker has to be one
 * data912 lists, so a typo can't create a junk instrument that never gets a
 * price.
 */
/** What the client needs of a stored instrument (not the "was it new" flag). */
const option = (i: {
  id: string;
  symbol: string;
  name: string;
  currency: string;
  priceDivisor: number;
}) => ({
  id: i.id,
  symbol: i.symbol,
  name: i.name,
  currency: i.currency,
  priceDivisor: i.priceDivisor,
});

export async function createCedear(ticker: unknown) {
  const session = await requireSession();
  const parsed = cedearTickerSchema.safeParse(ticker);
  if (!parsed.success) return { ok: false as const, error: "unknown" as const };
  let listed: boolean;
  try {
    listed = (await liveSymbols("cedears")).has(parsed.data);
  } catch {
    return { ok: false as const, error: "unavailable" as const };
  }
  if (!listed) return { ok: false as const, error: "unknown" as const };
  const base = parsed.data;
  const userId = session.user.id;
  // Name, type and exchange come from Yahoo; without them the CEDEAR is still
  // created (under its ticker) and the underlying is left for the user.
  const profile = await yahooProfile(base).catch(() => null);
  const cedear = await findOrCreateCedear(userId, base, profile?.name);
  const underlying = profile
    ? await findOrCreateUnderlying(userId, base, profile)
    : null;
  for (const i of [cedear, underlying]) {
    if (!i?.created) continue;
    try {
      await backfillPrices(i.symbol);
    } catch {
      /* the daily cron will fill it */
    }
  }
  refresh();
  return {
    ok: true as const,
    instrument: option(cedear),
    underlying: underlying ? option(underlying) : null,
  };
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
