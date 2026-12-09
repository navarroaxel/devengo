import Decimal from "decimal.js";
import { and, eq, inArray } from "drizzle-orm";
import {
  performanceKey,
  summarizePerformance,
  type PerformanceInput,
} from "@/lib/investments/performance";
import { getDb } from "@/server/db";
import { investmentTxn } from "@/server/db/schema";
import { convert } from "./fx";
import { loadRateTable } from "./fx-db";
import { getHoldings } from "./investments";

/**
 * Real return per asset in USD (MEP): what was paid at each purchase date's
 * rate against today's value, plus every payment received. Holding the same
 * ARS CEDEAR through a peso devaluation therefore shows its dollar result.
 */
export async function getPerformance(
  userId: string,
  today: string,
  stablecoinPeg?: boolean,
) {
  const { groups } = await getHoldings(userId, today, "USD_MEP", {
    stablecoinPeg,
  });
  const holdings = groups.flatMap((g) => g.types.flatMap((t) => t.rows));
  const lookup = await loadRateTable("mep", today);
  const toUsd = (amount: Decimal.Value, cur: string, date: string) =>
    convert(amount, cur, "USD", date, "mep", lookup).catch(() => null);

  const ids = [...new Set(holdings.map((h) => h.instrumentId))];
  const paid = ids.length
    ? await getDb()
        .select({
          instrumentId: investmentTxn.instrumentId,
          date: investmentTxn.date,
          currency: investmentTxn.currency,
          amount: investmentTxn.amount,
        })
        .from(investmentTxn)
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
    : [];
  const incomeById = new Map<string, Decimal>();
  for (const p of paid) {
    if (!p.instrumentId || p.amount == null) continue;
    const usd = await toUsd(p.amount, p.currency, p.date);
    if (usd)
      incomeById.set(
        p.instrumentId,
        (incomeById.get(p.instrumentId) ?? new Decimal(0)).plus(usd),
      );
  }

  const inputs: PerformanceInput[] = [];
  const seenIncome = new Set<string>();
  for (const h of holdings) {
    if (!h.baseValue) continue;
    // Cost at each purchase date's rate; if any lot has no rate, the whole
    // position falls back to its cost at today's rate.
    let invested: Decimal | null = new Decimal(0);
    for (const lot of h.lots) {
      if (lot.kind !== "buy") continue;
      const usd = await toUsd(lot.cost, h.currency, lot.date);
      invested = usd && invested ? invested.plus(usd) : null;
    }
    invested ??= h.baseCost ?? new Decimal(0);
    // Income belongs to the instrument, which can sit in several accounts.
    const income = seenIncome.has(h.instrumentId)
      ? new Decimal(0)
      : (incomeById.get(h.instrumentId) ?? new Decimal(0));
    seenIncome.add(h.instrumentId);
    inputs.push({
      key: performanceKey(h.symbol, h.type),
      name: h.name,
      invested,
      value: h.baseValue,
      income,
    });
  }
  return summarizePerformance(inputs);
}
