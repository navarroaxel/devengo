import type { RateType } from "@/lib/schemas/fx";

/** A stored quote (the "venta" side) and the one before it. */
export interface StoredRate {
  rateType: RateType;
  date: string;
  rate: string;
  prevRate: string | null;
}

export interface LiveQuote {
  buy: string | null;
  sell: string | null;
}

export interface RateRow {
  rateType: RateType;
  /** ARS per USD, the "venta" side. */
  rate: string;
  /** ARS per USD, the "compra" side, when known. */
  buy: string | null;
  /** The close to measure the day's move against. */
  reference: string | null;
  /** Date of `rate`; today when it comes from the live quote. */
  date: string;
}

/**
 * Picks what to show per rate. fx_rate is written by an evening cron, so during
 * the day its latest row is the previous session: the live quote is the current
 * price and the stored row is the reference close. Without a live quote, fall
 * back to the stored rate against the one before it.
 */
export function rateRows(
  types: readonly RateType[],
  stored: StoredRate[],
  live: Partial<Record<RateType, LiveQuote>>,
  today: string,
): RateRow[] {
  return types.flatMap((rateType): RateRow[] => {
    const r = stored.find((x) => x.rateType === rateType);
    const q = live[rateType];
    if (q?.sell) {
      return [
        {
          rateType,
          rate: q.sell,
          buy: q.buy,
          // Without any stored close there is nothing to measure the move against.
          reference: r ? (r.date < today ? r.rate : r.prevRate) : null,
          date: today,
        },
      ];
    }
    if (!r) return [];
    return [
      {
        rateType,
        rate: r.rate,
        buy: q?.buy ?? null,
        reference: r.prevRate,
        date: r.date,
      },
    ];
  });
}
