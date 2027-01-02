import Decimal from "decimal.js";
import { getLocale, getTranslations } from "next-intl/server";
import { businessToday } from "@/lib/dates";
import { LOYALTY_MIN_BALANCE_USD, LOYALTY_TIERS } from "@/lib/nexo-loyalty";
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
        className="flex flex-col gap-1 rounded-lg border p-4 text-sm"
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
  const pct = (d: Decimal) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(
      d.toNumber(),
    );
  const min = LOYALTY_TIERS.find((x) => x.tier === s.tier)!.minSharePct;

  return (
    <section
      data-testid="nexo-loyalty"
      className="flex flex-col gap-1 rounded-lg border p-4 text-sm"
    >
      <h2 className="flex items-center gap-2 font-semibold">
        {/* Decorative: the tier name is right beside it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/loyalty/nexo-${s.tier}.svg`}
          alt=""
          width={28}
          height={28}
        />
        {t("title")}: {t(`tier.${s.tier}`)}
      </h2>
      <p className="text-muted-foreground">
        {t("share", {
          pct: pct(s.sharePct),
          nexo: usd(s.nexoUsd),
          total: usd(s.portfolioUsd),
          others: usd(s.portfolioUsd.minus(s.nexoUsd)),
        })}
      </p>
      {!s.eligible && (
        <p className="text-amber-700 dark:text-amber-400">
          {t("belowMin", { min: usd(new Decimal(LOYALTY_MIN_BALANCE_USD)) })}
        </p>
      )}
      {s.cushionUsd && (
        <p className="text-muted-foreground">
          {t("cushion", {
            min,
            amount: usd(s.cushionUsd, Decimal.ROUND_DOWN),
            tier: t(`tier.${s.tier}`),
          })}
        </p>
      )}
      {s.next && s.toNextUsd && (
        <p className="text-muted-foreground">
          {t("toNext", {
            amount: usd(s.toNextUsd, Decimal.ROUND_UP),
            tier: t(`tier.${s.next}`),
          })}
        </p>
      )}
    </section>
  );
}
