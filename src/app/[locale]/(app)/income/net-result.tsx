import type Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import type { nextYearResult } from "@/server/services/income-estimate";

type Result = Awaited<ReturnType<typeof nextYearResult>>;

/** Next year's income against the spending run-rate of this year's closed months. */
export function NetResult({
  result,
  view,
  money,
}: {
  result: Result;
  view: (ars: Decimal) => Decimal;
  money: (v: Decimal.Value) => string;
}) {
  const t = useTranslations("Income");
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="mb-3 font-semibold">
        {t("netTitle", { year: result.year })}
      </h2>
      <dl className="grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted-foreground">{t("netIncome")}</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {money(view(result.income).toFixed(0))}
          </dd>
          <p className="text-xs text-muted-foreground">
            {t("netGross", { amount: money(view(result.gross).toFixed(0)) })}
          </p>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">
            {t("netSpending", { year: result.baseYear })}
          </dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {money(view(result.spending).toFixed(0))}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("netResult")}</dt>
          <dd
            className={`text-2xl font-semibold tabular-nums ${result.net.gte(0) ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
          >
            {money(view(result.net).toFixed(0))}
          </dd>
          <p className="text-xs text-muted-foreground">
            {t("netPerMonth", {
              amount: money(view(result.net.div(12)).toFixed(0)),
            })}
          </p>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        {t("netNote", { months: result.baseMonths, year: result.baseYear })}
      </p>
      {result.excluded.gt(0) && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t("netExcluded", {
            amount: money(view(result.excluded).toFixed(0)),
          })}
        </p>
      )}
    </section>
  );
}
