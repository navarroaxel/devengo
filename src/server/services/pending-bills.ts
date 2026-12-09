import "server-only";
import Decimal from "decimal.js";
import { convert, type RateLookup } from "@/server/services/fx";
import { listOccurrences } from "@/server/services/bills";

/**
 * Bills due in [from, to] that are still unpaid, summed in ARS (other
 * currencies at the MEP rate of `today`). Occurrences without an amount, or
 * without a rate, are counted out rather than guessed.
 */
export async function pendingBillsArs(
  userId: string,
  from: string,
  to: string,
  today: string,
  lookup: RateLookup,
) {
  let total = new Decimal(0);
  let count = 0;
  for (const o of await listOccurrences(userId, from, to)) {
    if (o.status !== "upcoming" && o.status !== "due") continue;
    const amt = o.amount ?? o.expectedAmount;
    if (!amt) continue;
    total = total.plus(
      await convert(amt, o.currency, "ARS", today, "mep", lookup).catch(
        () => new Decimal(0),
      ),
    );
    count++;
  }
  return { total, count };
}
