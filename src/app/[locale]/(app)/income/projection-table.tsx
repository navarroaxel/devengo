import type Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import type { ProjectedMonth } from "@/lib/income-projection";

/** Month-by-month projection of income, investing and capital. */
export function ProjectionTable({
  projection,
  view,
  money,
  monthLabel,
  salaryRate,
  mep,
}: {
  projection: ProjectedMonth[];
  view: (ars: Decimal) => Decimal;
  money: (v: Decimal.Value) => string;
  monthLabel: (m: string) => string;
  /** Null: no recorded pay yet, the salary uses the MEP like the investments. */
  salaryRate: string | null;
  mep: string;
}) {
  const t = useTranslations("Income");
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="mb-3 font-semibold">{t("tableTitle")}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="py-1 pr-3 font-normal">{t("month")}</th>
              <th className="py-1 pr-3 text-right font-normal">
                {t("salary")}
              </th>
              <th className="py-1 pr-3 text-right font-normal">
                {t("billing")}
              </th>
              <th className="py-1 pr-3 text-right font-normal">
                {t("income")}
              </th>
              <th className="py-1 pr-3 text-right font-normal">
                {t("invested")}
              </th>
              <th className="py-1 pr-3 text-right font-normal">{t("left")}</th>
              <th className="py-1 pr-3 text-right font-normal">
                {t("bondInterest")}
              </th>
              <th className="py-1 text-right font-normal">{t("capital")}</th>
            </tr>
          </thead>
          <tbody>
            {projection.map((p) => (
              <tr key={p.month} className="border-t">
                <td className="py-1.5 pr-3">{monthLabel(p.month)}</td>
                <td className="pr-3 text-right tabular-nums">
                  {money(view(p.bySource.salary).toFixed(0))}
                </td>
                <td className="pr-3 text-right tabular-nums">
                  {money(view(p.bySource.billing).toFixed(0))}
                </td>
                <td className="pr-3 text-right font-medium tabular-nums">
                  {money(view(p.income).toFixed(0))}
                </td>
                <td className="pr-3 text-right tabular-nums">
                  {money(view(p.invested).toFixed(0))}
                </td>
                <td className="pr-3 text-right tabular-nums">
                  {money(view(p.left).toFixed(0))}
                </td>
                <td className="pr-3 text-right text-muted-foreground tabular-nums">
                  {p.bondInterest.isZero()
                    ? "—"
                    : money(view(p.bondInterest).toFixed(0))}
                </td>
                <td className="text-right tabular-nums">
                  {money(view(p.capital).toFixed(0))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {salaryRate
          ? t("assumptions", {
              salaryRate: Number(salaryRate),
              mep: Number(mep),
            })
          : t("assumptionsMep", { mep: Number(mep) })}
      </p>
    </section>
  );
}
