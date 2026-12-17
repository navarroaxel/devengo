import Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { NetWorth } from "@/lib/networth";
import { formatMoney, formatPercent } from "@/lib/money";
import { breakdownSeries, OTHER_KEY } from "@/lib/networth-breakdown";
import { runwayMonths, savingsSummary } from "@/lib/savings";
import { listSnapshots } from "@/server/services/networth";
import { monthlyFlows } from "@/server/services/savings";
import { addDays } from "@/lib/bills/recurrence";
import { NetWorthBreakdownChart } from "./networth-breakdown-chart";

/**
 * The slow-moving read of the portfolio: what the assets were made of over
 * the last year, and how much of the income is saved and for how long the
 * money lasts. An analysis, not a daily number, so it lives here and not on
 * the dashboard.
 */
export async function Analysis({
  userId,
  today,
  cur,
  locale,
  nw,
  typeLabel,
}: {
  userId: string;
  today: string;
  cur: "ARS" | "USD";
  locale: string;
  nw: NetWorth;
  typeLabel: (key: string) => string;
}) {
  const t = await getTranslations("Dashboard");
  const month = today.slice(0, 7);
  const [snaps, flows] = await Promise.all([
    listSnapshots(userId, addDays(today, -365)),
    monthlyFlows(userId, today),
  ]);
  const money = (v: Decimal.Value) => formatMoney(v, cur, locale);
  const pct = (v: Decimal) => formatPercent(v, locale).replace("+", "");

  // Today's live figures close the history, as in the net worth chart.
  const strings = (r: NetWorth["byType"]) =>
    Object.fromEntries(
      Object.entries(r).map(([k, v]) => [
        k,
        { ars: v.ars.toFixed(), usd: v.usd.toFixed() },
      ]),
    );
  const history = [
    ...snaps.filter((s) => s.date < today),
    {
      date: today,
      breakdown: {
        byType: strings(nw.byType),
        byCurrency: strings(nw.byCurrency),
      },
    },
  ];
  const breakdown = {
    byType: breakdownSeries(history, "byType", cur),
    byCurrency: breakdownSeries(history, "byCurrency", cur),
  };
  const labels: Record<string, string> = { [OTHER_KEY]: t("other") };
  for (const k of breakdown.byType.keys)
    if (k !== OTHER_KEY) labels[k] = typeLabel(k);

  // Rate and runway are worked out in USD (MEP), so a year of peso inflation
  // does not weigh the recent months more than the old ones.
  const savings = savingsSummary(
    flows.map((f) => f.usd),
    month,
  );
  // Skipped transactions make income or expenses look smaller than they were.
  const unconverted = flows.reduce((n, f) => n + f.unconverted, 0);
  const avgExpense =
    cur === "USD"
      ? savings.avgExpense
      : savingsSummary(
          flows.map((f) => f.ars),
          month,
        ).avgExpense;
  const runwayCash = runwayMonths(
    nw.byType.cash?.usd ?? new Decimal(0),
    savings.avgExpense,
  );
  const runwayAll = runwayMonths(nw.total.usd, savings.avgExpense);
  const monthsLabel = (v: Decimal) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
      v.toNumber(),
    );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <section className="min-w-0 rounded-xl border bg-card p-5 lg:col-span-2">
        <h2 className="mb-3 font-semibold">
          {t("assetsOverTime")} ({cur})
        </h2>
        {breakdown.byType.points.length > 1 ? (
          <NetWorthBreakdownChart
            series={breakdown}
            labels={labels}
            viewLabels={{
              byType: t("byAssetClass"),
              byCurrency: t("byCurrency"),
            }}
            title={t("assetsOverTime")}
            currency={cur}
            locale={locale}
          />
        ) : (
          <p className="text-sm text-muted-foreground">{t("noHistory")}</p>
        )}
      </section>

      <section className="rounded-xl border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">{t("savingsTitle")}</h2>
          <Link href="/transactions/summary" className="text-sm underline">
            {t("details")}
          </Link>
        </div>
        {savings.avgExpense === null ? (
          <p className="text-sm text-muted-foreground">{t("savingsEmpty")}</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {t("savingsRate", { count: savings.rateMonths })}
            </p>
            <p className="text-3xl font-semibold tabular-nums">
              {savings.rate ? pct(savings.rate) : "—"}
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              {t("avgExpense", { count: savings.avgMonths })}
            </p>
            <p className="text-xl font-semibold tabular-nums">
              {avgExpense ? money(avgExpense.toFixed()) : "—"}
            </p>
            {unconverted > 0 && (
              <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
                {t("savingsUnconverted", { count: unconverted })}
              </p>
            )}
            <p className="mt-3 text-sm text-muted-foreground">{t("runway")}</p>
            <ul className="flex flex-col gap-1 text-sm">
              <li className="flex justify-between gap-3">
                <span>{t("runwayCash")}</span>
                <span className="tabular-nums">
                  {runwayCash
                    ? t("runwayMonths", { n: monthsLabel(runwayCash) })
                    : "—"}
                </span>
              </li>
              <li className="flex justify-between gap-3">
                <span>{t("runwayAll")}</span>
                <span className="tabular-nums">
                  {runwayAll
                    ? t("runwayMonths", { n: monthsLabel(runwayAll) })
                    : "—"}
                </span>
              </li>
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
