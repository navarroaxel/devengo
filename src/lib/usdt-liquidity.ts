export interface ExchangeBid {
  id: string;
  /** What an exchange pays per USDT before fees, in the pair's fiat (ARS or USD). */
  bid: number;
  /** Same, net of the exchange's fees: what actually lands in your account. */
  netBid: number;
  /** ARS you pay per USDT when buying from the exchange, net of fees (the spread is netAsk - netBid). */
  netAsk: number;
}

/** The exchange paying the most ARS per USDT after fees, or null if none. */
export function bestBid(bids: ExchangeBid[]): ExchangeBid | null {
  return bids.reduce<ExchangeBid | null>(
    (best, b) => (!best || b.netBid > best.netBid ? b : best),
    null,
  );
}
