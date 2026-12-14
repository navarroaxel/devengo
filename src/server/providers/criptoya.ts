import { z } from "zod";
import type { ExchangeBid } from "@/lib/usdt-liquidity";

/** Exchanges where the user sells USDT for ARS, in CriptoYa's ids. */
export const USDT_EXCHANGES = ["fiwind", "belo", "satoshitango"] as const;

const quoteSchema = z.object({
  bid: z.number(),
  totalBid: z.number(),
  totalAsk: z.number(),
});

/**
 * Volume (in USDT) CriptoYa uses to net out fees. Its website defaults to 500,
 * so the same value keeps our prices aligned with what the user sees there.
 */
const VOLUME = 500;

/**
 * Current USDT/ARS buy prices of each exchange from CriptoYa's public API (no
 * key). Exchanges missing from the answer are dropped. Short timeout: the
 * dashboard must not wait on it.
 */
export async function usdtArsBids(
  exchanges: readonly string[] = USDT_EXCHANGES,
): Promise<ExchangeBid[]> {
  const res = await fetch(`https://criptoya.com/api/USDT/ARS/${VOLUME}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`criptoya responded ${res.status}`);
  const json = (await res.json()) as Record<string, unknown>;
  const out: ExchangeBid[] = [];
  for (const id of exchanges) {
    const parsed = quoteSchema.safeParse(json[id]);
    if (parsed.success)
      out.push({
        id,
        bid: parsed.data.bid,
        netBid: parsed.data.totalBid,
        netAsk: parsed.data.totalAsk,
      });
  }
  return out;
}
