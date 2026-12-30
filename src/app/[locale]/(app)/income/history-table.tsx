"use client";

import Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  HISTORY_RANGES,
  historyTable,
  rangeStart,
  type HistoryRange,
} from "@/lib/income-history";
import { formatMoney } from "@/lib/money";

/**
 * What was really received, month by month. The page sends every month and the
 * range switch only filters them here, so it never reloads the page.
 */
export function HistoryTable({
  rows: all,
  thisMonth,
  currency,
  locale,
}: {
  rows: { month: string; salary: string; billing: string }[];
  thisMonth: string;
  currency: string;
  locale: string;
}) {
  const t = useTranslations("Income");
  const [range, setRange] = useState<HistoryRange>("6");
  const from = rangeStart(range, thisMonth);
  const { rows, closed } = historyTable(
    all.filter((r) => from === null || r.month >= from),
    thisMonth,
  );
  const money = (v: Decimal.Value) => formatMoney(v, currency, locale);
  const monthLabel = (m: string) =>
    new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    })
      .format(new Date(`${m}-01T00:00:00Z`))
      .replace(".", "");
  const rangeLabel: Record<HistoryRange, string> = {
    "6": t("range6"),
    "12": t("range12"),
    all: t("rangeAll"),
  };
  const hasIncome = rows.some((r) => !r.total.isZero());
  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("historyTitle")}</h2>
        <div
          role="group"
          aria-label={t("historyRange")}
          className="flex gap-1 rounded-lg border p-0.5 text-sm"
        >
          {HISTORY_RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`rounded-md px-3 py-1 ${range === r ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {rangeLabel[r]}
            </button>
          ))}
        </div>
      </div>
      {!hasIncome ? (
        <p className="text-sm text-muted-foreground">{t("historyEmpty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-normal">{t("month")}</th>
                <th className="py-1 pr-3 text-right font-normal">
                  {t("billing")}
                </th>
                <th className="py-1 pr-3 text-right font-normal">
                  {t("salary")}
                </th>
                <th className="py-1 text-right font-normal">{t("income")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className="border-t">
                  <td className="py-1.5 pr-3">
                    {monthLabel(r.month)}
                    {r.inProgress && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {t("inProgress")}
                      </span>
                    )}
                  </td>
                  <td className="pr-3 text-right tabular-nums">
                    {r.billing.isZero() ? "—" : money(r.billing.toFixed(0))}
                  </td>
                  <td className="pr-3 text-right tabular-nums">
                    {r.salary.isZero() ? "—" : money(r.salary.toFixed(0))}
                  </td>
                  <td className="text-right font-medium tabular-nums">
                    {money(r.total.toFixed(0))}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t font-medium">
                <td className="py-1.5 pr-3" colSpan={3}>
                  {t("historyTotal")}
                </td>
                <td className="text-right tabular-nums">
                  {money(closed.total.toFixed(0))}
                </td>
              </tr>
              <tr className="text-muted-foreground">
                <td className="py-1 pr-3" colSpan={3}>
                  {t("historyAverage")}
                </td>
                <td className="text-right tabular-nums">
                  {money(closed.average.toFixed(0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{t("historyNote")}</p>
    </section>
  );
}
