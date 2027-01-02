import Decimal from "decimal.js";

export type LoyaltyTier = "base" | "silver" | "gold" | "platinum";

/**
 * Nexo's public rule: the tier is the share of NEXO against the rest of the
 * Nexo portfolio, and the program only applies above a minimum balance. Keep the
 * numbers here so a change on Nexo's side is a one-line edit.
 */
export const LOYALTY_MIN_BALANCE_USD = 1000;
export const LOYALTY_TIERS: { tier: LoyaltyTier; minSharePct: number }[] = [
  { tier: "base", minSharePct: 0 },
  { tier: "silver", minSharePct: 1 },
  { tier: "gold", minSharePct: 5 },
  { tier: "platinum", minSharePct: 10 },
];

export interface LoyaltyStatus {
  portfolioUsd: Decimal;
  nexoUsd: Decimal;
  /** NEXO as a percentage of the rest of the portfolio. */
  sharePct: Decimal;
  tier: LoyaltyTier;
  eligible: boolean;
  /**
   * False when some holding has no price or FX rate, so the numbers are a
   * floor and the tier cannot be trusted; callers should not show it.
   */
  complete: boolean;
  /** Next tier up, or null at the top. */
  next: LoyaltyTier | null;
  /** NEXO value (USD) to add, with the rest unchanged, to reach `next`. */
  toNextUsd: Decimal | null;
  /**
   * How far the NEXO value can fall, or how much other assets can be added,
   * before dropping a tier (USD); null at the lowest tier.
   */
  cushionUsd: Decimal | null;
}

export function loyaltyStatus(
  nexoUsd: Decimal.Value,
  portfolioUsd: Decimal.Value,
): LoyaltyStatus {
  const nx = new Decimal(nexoUsd);
  const total = new Decimal(portfolioUsd);
  const others = total.minus(nx);
  // Nexo's app shows NEXO against the rest of the portfolio, not the total
  // (checked against a real balance: 14.8% where NEXO/total gave 12.9%).
  const sharePct = others.gt(0)
    ? nx.div(others).mul(100)
    : new Decimal(nx.gt(0) ? 100 : 0);
  let idx = 0;
  LOYALTY_TIERS.forEach((t, i) => {
    if (sharePct.gte(t.minSharePct)) idx = i;
  });
  const cur = LOYALTY_TIERS[idx];
  const nextTier = LOYALTY_TIERS[idx + 1];
  return {
    portfolioUsd: total,
    nexoUsd: nx,
    sharePct,
    tier: cur.tier,
    eligible: total.gte(LOYALTY_MIN_BALANCE_USD),
    complete: true,
    next: nextTier?.tier ?? null,
    toNextUsd: nextTier
      ? Decimal.max(0, others.mul(nextTier.minSharePct / 100).minus(nx))
      : null,
    cushionUsd:
      cur.minSharePct > 0
        ? Decimal.max(0, nx.minus(others.mul(cur.minSharePct / 100)))
        : null,
  };
}

export const isNexoAccount = (name: string) =>
  name.trim().toLowerCase() === "nexo";

interface GroupLike {
  accountName: string;
  types: { rows: { symbol: string; baseValue: Decimal | null }[] }[];
}

/** Loyalty status of the Nexo account in a holdings result; null without one. */
export function nexoLoyaltyOf(groups: GroupLike[]): LoyaltyStatus | null {
  const g = groups.find((x) => isNexoAccount(x.accountName));
  if (!g) return null;
  let nexo = new Decimal(0);
  let total = new Decimal(0);
  let complete = true;
  for (const ty of g.types)
    for (const h of ty.rows) {
      // No value is not zero value: an unpriced holding skews the share.
      if (!h.baseValue) complete = false;
      const v = h.baseValue ?? new Decimal(0);
      total = total.plus(v);
      if (h.symbol === "NEXO") nexo = nexo.plus(v);
    }
  return { ...loyaltyStatus(nexo, total), complete };
}
