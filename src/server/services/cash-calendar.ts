import "server-only";
import Decimal from "decimal.js";
import {
  bondEvents,
  collapseEarn,
  type CashEvent,
} from "@/lib/investments/cash-calendar";
import { projectedPayouts } from "./earn";
import { getHoldings } from "./investments";

/**
 * Every payment the user's investments will make up to `until`: bond and ON
 * coupons and amortizations from the loaded schedules, plus the interest
 * the earn deposits are expected to pay.
 */
export async function loadCashEvents(
  userId: string,
  today: string,
  until: string,
  baseCurrency: string,
): Promise<CashEvent[]> {
  const { groups } = await getHoldings(userId, today, baseCurrency, {});
  const rows = groups.flatMap((g) => g.types.flatMap((t) => t.rows));

  const events: CashEvent[] = [];
  const priceByInstrument = new Map<string, Decimal>();
  for (const r of rows) {
    if (r.price)
      priceByInstrument.set(
        r.instrumentId,
        new Decimal(r.price).div(r.divisor),
      );
    for (const p of r.payments)
      events.push(
        ...bondEvents(p, {
          symbol: r.symbol,
          accountName: r.accountName,
          currency: r.currency,
        }),
      );
  }

  for (const d of await projectedPayouts(userId, until)) {
    // Interest is paid in units of the asset; value it at the latest price.
    const unit = priceByInstrument.get(d.instrumentId) ?? new Decimal(1);
    for (const p of d.payouts)
      events.push({
        date: p.date,
        kind: "earn",
        symbol: d.symbol,
        accountName: d.accountName,
        currency: d.currency,
        amount: new Decimal(p.quantity).mul(unit),
      });
  }
  return collapseEarn(events.filter((e) => e.date >= today && e.date <= until));
}
