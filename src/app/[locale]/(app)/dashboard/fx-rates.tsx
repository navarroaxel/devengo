import Decimal from "decimal.js";
import { Banknote, Globe, Landmark, LineChart } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { shortDate } from "@/lib/dates";
import { rateRows } from "@/lib/fx-display";
import { formatPercent } from "@/lib/money";
import type { RateType } from "@/lib/schemas/fx";
import { getLiveQuotes } from "@/server/providers/dolarapi";
import { latestRates } from "@/server/services/fx-db";

const SHOWN: readonly RateType[] = ["oficial", "mep", "ccl", "blue"];

// One tinted icon per rate so the tiles are told apart at a glance. Shades
// follow the app palette: -600 on light and -400 on dark, like its other
// emerald/amber accents, so the icons keep contrast in both themes.
const ICONS = {
  oficial: {
    Icon: Landmark,
    tint: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
  blue: {
    Icon: Banknote,
    tint: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  },
  mep: {
    Icon: LineChart,
    tint: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  },
  ccl: {
    Icon: Globe,
    tint: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  },
} as const;

/** Round US flag, the counterpart of the Tether coin in the USDT widget. Decorative. */
function UsFlag() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <clipPath id="fx-us-flag">
        <circle cx="16" cy="16" r="16" />
      </clipPath>
      <g clipPath="url(#fx-us-flag)">
        <rect width="32" height="32" fill="#fff" />
        <rect y="0.000" width="32" height="2.462" fill="#B22234" />
        <rect y="4.923" width="32" height="2.462" fill="#B22234" />
        <rect y="9.846" width="32" height="2.462" fill="#B22234" />
        <rect y="14.769" width="32" height="2.462" fill="#B22234" />
        <rect y="19.692" width="32" height="2.462" fill="#B22234" />
        <rect y="24.615" width="32" height="2.462" fill="#B22234" />
        <rect y="29.538" width="32" height="2.462" fill="#B22234" />
        <rect width="14" height="17.231" fill="#3C3B6E" />
        <circle cx="2.6" cy="3.2" r="0.7" fill="#fff" />
        <circle cx="5.4" cy="3.2" r="0.7" fill="#fff" />
        <circle cx="8.2" cy="3.2" r="0.7" fill="#fff" />
        <circle cx="11.0" cy="3.2" r="0.7" fill="#fff" />
        <circle cx="2.6" cy="6.0" r="0.7" fill="#fff" />
        <circle cx="5.4" cy="6.0" r="0.7" fill="#fff" />
        <circle cx="8.2" cy="6.0" r="0.7" fill="#fff" />
        <circle cx="11.0" cy="6.0" r="0.7" fill="#fff" />
        <circle cx="2.6" cy="8.8" r="0.7" fill="#fff" />
        <circle cx="5.4" cy="8.8" r="0.7" fill="#fff" />
        <circle cx="8.2" cy="8.8" r="0.7" fill="#fff" />
        <circle cx="11.0" cy="8.8" r="0.7" fill="#fff" />
      </g>
    </svg>
  );
}

/** USD/ARS quotes side by side, with the day's move and the gap to the official rate. */
export async function FxRates({
  today,
  locale,
}: {
  today: string;
  locale: string;
}) {
  const t = await getTranslations("Dashboard");
  const [stored, live] = await Promise.all([
    latestRates(SHOWN, today),
    // If the live source is down, fall back to the stored quotes.
    getLiveQuotes().catch(
      (): Awaited<ReturnType<typeof getLiveQuotes>> => ({}),
    ),
  ]);
  const rates = rateRows(stored, live, today);
  if (rates.length === 0) return null;
  // Display only: the quote is always ARS per USD, so no currency code.
  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    // Spanish skips the separator on 4-digit numbers (1645,00); keep it always.
    useGrouping: "always",
  });
  const official = rates.find((r) => r.rateType === "oficial");
  const asOf = rates.reduce((d, r) => (r.date > d ? r.date : d), "");

  return (
    <section className="min-w-80 flex-1 rounded-xl border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <UsFlag />
          {t("fxTitle")}
        </h2>
      </div>
      <ul className="flex flex-col gap-3 text-sm">
        {rates.map((r) => {
          const rate = new Decimal(r.rate);
          const icon = ICONS[r.rateType as keyof typeof ICONS];
          const day =
            r.reference && !new Decimal(r.reference).isZero()
              ? rate.div(r.reference).minus(1)
              : null;
          const gap =
            official &&
            !new Decimal(official.rate).isZero() &&
            r.rateType !== "oficial"
              ? rate.div(official.rate).minus(1)
              : null;
          return (
            <li
              key={r.rateType}
              className="flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2.5">
                {icon && (
                  <span
                    className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg ${icon.tint}`}
                    aria-hidden
                  >
                    <icon.Icon className="size-4" />
                  </span>
                )}
                <span className="flex flex-col leading-tight">
                  <span className="font-medium">{t(`fx.${r.rateType}`)}</span>
                  {gap && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {t("fxGap", { pct: formatPercent(gap, locale) })}
                    </span>
                  )}
                </span>
              </span>
              <span className="flex flex-col items-end leading-tight tabular-nums">
                <span className="font-semibold">
                  {number.format(rate.toNumber())}
                  {r.buy && (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      / {number.format(Number(r.buy))}
                    </span>
                  )}
                </span>
                <span className="flex gap-x-2 text-xs">
                  {r.date !== asOf && (
                    <span className="text-amber-600">
                      {shortDate(r.date, today, locale)}
                    </span>
                  )}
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
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
