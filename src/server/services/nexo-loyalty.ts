import {
  isNexoAccount,
  nexoLoyaltyOf,
  type LoyaltyStatus,
} from "@/lib/nexo-loyalty";
import { getHoldings } from "@/server/services/investments";
import { listAccounts } from "@/server/services/reference";

/**
 * Loyalty status of the user's Nexo account, or null without one. Every
 * instrument type counts and the value is in USD (MEP), whatever the user
 * displays, so the badge and the card always agree. Only what is already
 * held counts: a purchase dated in the future cannot raise today's tier.
 */
export async function getNexoLoyalty(
  userId: string,
  today: string,
  stablecoinPeg?: boolean,
): Promise<{ accountId: string; status: LoyaltyStatus } | null> {
  // Look the account up first: with none, nothing else is valued.
  const nexo = (await listAccounts(userId)).find((a) => isNexoAccount(a.name));
  if (!nexo) return null;
  const { groups } = await getHoldings(userId, today, "USD_MEP", {
    stablecoinPeg,
    asOf: today,
    accountId: nexo.id,
  });
  const status = nexoLoyaltyOf(groups);
  return status ? { accountId: nexo.id, status } : null;
}
