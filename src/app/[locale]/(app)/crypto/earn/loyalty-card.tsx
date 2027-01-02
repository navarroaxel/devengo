import Decimal from "decimal.js";
import { getLocale, getTranslations } from "next-intl/server";
import { NexoLoyaltyIcon } from "@/components/nexo-loyalty-icon";
import { businessToday } from "@/lib/dates";
import { LOYALTY_MIN_BALANCE_USD } from "@/lib/nexo-loyalty";
import { getNexoLoyalty } from "@/server/services/nexo-loyalty";

/** Nexo loyalty tier from the NEXO share of the Nexo account's holdings. */
export async function LoyaltyCard({
  userId,
  stablecoinPeg,
}: {
  userId: string;
  stablecoinPeg?: boolean;
}) {
  const found = await getNexoLoyalty(userId, businessToday(), stablecoinPeg);
  if (!found) return null;
  const s = found.status;
  const t = await getTranslations("Loyalty");
  if (!s.complete)
    return (
      <section
        data-testid="nexo-loyalty"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-sm"
      >
        <h2 className="font-semibold">{t("title")}</h2>
        <p className="text-amber-700 dark:text-amber-400">{t("incomplete")}</p>
      </section>
    );
  const locale = await getLocale();
  // Cents, and rounded the safe way: what is missing rounds up and what can
  // be lost rounds down, so a small amount never reads as zero or as more.
  const usd = (d: Decimal, mode: Decimal.Rounding = Decimal.ROUND_HALF_UP) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
    }).format(d.toDecimalPlaces(2, mode).toNumber());
  return (
    <section
      data-testid="nexo-loyalty"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-sm"
    >
      <h2 className="flex items-center gap-2 font-semibold">
        <NexoLoyaltyIcon status={s} size={24} />
        {t(`tier.${s.tier}`)}
        <span className="font-normal text-muted-foreground">{t("title")}</span>
      </h2>
      {!s.eligible && (
        <p className="text-amber-700 dark:text-amber-400">
          {t("belowMin", { min: usd(new Decimal(LOYALTY_MIN_BALANCE_USD)) })}
        </p>
      )}
      {/* What matters to decide: what is missing to go up, or, at the top,
          how much can be lost. The share is in the icon's tooltip. */}
      {s.next && s.toNextUsd ? (
        <p className="text-muted-foreground">
          {t("toNext", {
            amount: usd(s.toNextUsd, Decimal.ROUND_UP),
            tier: t(`tier.${s.next}`),
          })}
        </p>
      ) : (
        s.cushionUsd && (
          <p className="text-muted-foreground">
            {t("cushion", {
              amount: usd(s.cushionUsd, Decimal.ROUND_DOWN),
              tier: t(`tier.${s.tier}`),
            })}
          </p>
        )
      )}
    </section>
  );
}
