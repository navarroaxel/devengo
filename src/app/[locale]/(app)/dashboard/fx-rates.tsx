import Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import { shortDate } from "@/lib/dates";
import { formatPercent } from "@/lib/money";
import type { RateType } from "@/lib/schemas/fx";
import { latestRates } from "@/server/services/fx-db";

const SHOWN: readonly RateType[] = ["oficial", "mep", "ccl", "blue"];

/** USD/ARS quotes side by side, with the day's move and the gap to the official rate. */
export async function FxRates({
  today,
  locale,
}: {
  today: string;
  locale: string;
}) {
  const t = await getTranslations("Dashboard");
  const rates = await latestRates(SHOWN, today);
  if (rates.length === 0) return null;
  // Display only: the quote is always ARS per USD, so no currency code.
  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const official = rates.find((r) => r.rateType === "oficial");
  const asOf = rates.reduce((d, r) => (r.date > d ? r.date : d), "");

  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{t("fxTitle")}</h2>
        <span className="text-xs text-muted-foreground">
          {t("fxAsOf", { date: shortDate(asOf, today, locale) })}
        </span>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rates.map((r) => {
          const rate = new Decimal(r.rate);
          const day =
            r.prevRate && !new Decimal(r.prevRate).isZero()
              ? rate.div(r.prevRate).minus(1)
              : null;
          const gap =
            official &&
            !new Decimal(official.rate).isZero() &&
            r.rateType !== "oficial"
              ? rate.div(official.rate).minus(1)
              : null;
          return (
            <li key={r.rateType} className="flex flex-col gap-0.5">
              <span className="text-sm text-muted-foreground">
                {t(`fx.${r.rateType}`)}
              </span>
              <span className="text-xl font-semibold tabular-nums">
                {number.format(rate.toNumber())}
              </span>
              <span className="flex flex-wrap gap-x-2 text-xs tabular-nums">
                {day && (
                  <span
                    className={
                      day.isZero()
                        ? "text-muted-foreground"
                        : day.isNegative()
                          ? "text-destructive"
                          : "text-emerald-600"
                    }
                  >
                    {formatPercent(day, locale)}
                  </span>
                )}
                {r.date !== asOf && (
                  <span className="text-amber-600">
                    {shortDate(r.date, today, locale)}
                  </span>
                )}
                {gap && (
                  <span className="text-muted-foreground">
                    {t("fxGap", { pct: formatPercent(gap, locale) })}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
