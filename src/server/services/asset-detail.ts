import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { toBondFlow, type BondFlow } from "@/lib/investments/bond-analytics";
import { belongsToAsset } from "@/lib/investments/asset-detail";
import { getDb } from "@/server/db";
import {
  bondCashflow,
  financeAccount,
  investmentTxn,
  instrument,
} from "@/server/db/schema";
import { convert } from "./fx";
import { loadRateTable } from "./fx-db";
import { getHoldings, type Holding } from "./investments";

export interface BondData {
  flows: BondFlow[];
  meta: Record<string, unknown>;
}

export interface ReceivedPayment {
  date: string;
  type: string;
  symbol: string;
  accountName: string;
  currency: string;
  amount: string;
}

/** Full schedule (past and future) and fact-sheet data for the given instruments. */
export async function loadBondData(
  ids: string[],
): Promise<Map<string, BondData>> {
  const db = getDb();
  const bonds = new Map<string, BondData>();
  if (!ids.length) return bonds;
  const metas = await db
    .select({ id: instrument.id, metadata: instrument.metadata })
    .from(instrument)
    .where(inArray(instrument.id, ids));
  const flows = await db
    .select()
    .from(bondCashflow)
    .where(inArray(bondCashflow.instrumentId, ids));
  for (const m of metas)
    bonds.set(m.id, {
      meta: (m.metadata ?? {}) as Record<string, unknown>,
      flows: flows.filter((f) => f.instrumentId === m.id).map(toBondFlow),
    });
  return bonds;
}

/** Everything the asset page needs: current holdings and payments already received. */
export async function loadAsset(
  userId: string,
  today: string,
  base: string,
  key: string,
  stablecoinPeg?: boolean,
): Promise<{
  holdings: Holding[];
  received: ReceivedPayment[];
  /** Full schedule (past and future) and fact-sheet data per instrument. */
  bonds: Map<string, BondData>;
}> {
  const { groups } = await getHoldings(userId, today, base, { stablecoinPeg });
  const holdings = groups
    .flatMap((g) => g.types.flatMap((t) => t.rows))
    .filter((h) => belongsToAsset(h.symbol, key));

  const ids = [...new Set(holdings.map((h) => h.instrumentId))];
  if (!ids.length) return { holdings, received: [], bonds: new Map() };

  const db = getDb();
  const bonds = await loadBondData(ids);
  const received = await db
    .select({
      date: investmentTxn.date,
      type: investmentTxn.type,
      symbol: instrument.symbol,
      accountName: financeAccount.name,
      currency: investmentTxn.currency,
      amount: investmentTxn.amount,
    })
    .from(investmentTxn)
    .innerJoin(instrument, eq(instrument.id, investmentTxn.instrumentId))
    .innerJoin(financeAccount, eq(financeAccount.id, investmentTxn.accountId))
    .where(
      and(
        eq(investmentTxn.userId, userId),
        inArray(investmentTxn.instrumentId, ids),
        inArray(investmentTxn.type, [
          "dividend",
          "coupon",
          "amortization",
          "interest",
        ]),
      ),
    )
    .orderBy(desc(investmentTxn.date))
    .limit(100);
  return { holdings, received, bonds };
}

/**
 * CCL over MEP today. Bonds that pay in CCL dollars are quoted in MEP dollars,
 * so their quote has to be adjusted by this gap to compare with the cash flows.
 */
export async function cclOverMep(today: string): Promise<number> {
  const [mepRates, cclRates] = await Promise.all([
    loadRateTable("mep", today),
    loadRateTable("ccl", today),
  ]);
  const [mep, ccl] = await Promise.all([
    convert(1, "USD", "ARS", today, "mep", mepRates),
    convert(1, "USD", "ARS", today, "ccl", cclRates),
  ]);
  const k = Number(ccl) / Number(mep);
  return Number.isFinite(k) && k > 0 ? k : 1;
}

/** The adjustment to apply for one instrument (1 unless it pays in CCL). */
export const fxAdjFor = (
  meta: Record<string, unknown> | undefined,
  quoteCurrency: string,
  k: number,
): number =>
  meta?.paymentCurrency === "CCL" && quoteCurrency === "USD" ? k : 1;
