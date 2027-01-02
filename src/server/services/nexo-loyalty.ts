import { nexoLoyaltyOf, type LoyaltyStatus } from "@/lib/nexo-loyalty";
import { getHoldings } from "@/server/services/investments";

/**
 * Loyalty status of the user's Nexo account, or null without one. Every
 * instrument type counts and the value is in USD (MEP), whatever the user
 * displays, so the badge and the card always agree.
 */
export async function getNexoLoyalty(
  userId: string,
  today: string,
  stablecoinPeg?: boolean,
): Promise<{ accountId: string; status: LoyaltyStatus } | null> {
  const { groups } = await getHoldings(userId, today, "USD_MEP", {
    stablecoinPeg,
  });
  const status = nexoLoyaltyOf(groups);
  const g = groups.find((x) => x.accountName.trim().toLowerCase() === "nexo");
  return status && g ? { accountId: g.accountId, status } : null;
}
