import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { businessToday, isMonth, monthRange } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { savingsRate } from "@/lib/savings";
import { requireSession } from "@/server/auth";
import { loadRateTable } from "@/server/services/fx-db";
import { listCategories } from "@/server/services/reference";
import { monthlyFlows } from "@/server/services/savings";
import { summarize } from "@/server/services/summary";
import { summaryRows } from "@/server/services/transactions";

export default async function SummaryPage({
  params,
  searchParams,
}: PageProps<"/[locale]/transactions/summary">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Summary");
  const sp = await searchParams;
  const m = Array.isArray(sp.month) ? sp.month[0] : sp.month;
  const month = isMonth(m) ? m : businessToday().slice(0, 7);
  const currentMonth = businessToday().slice(0, 7);
  const { from, to } = monthRange(month);

  const today = businessToday();
  const [rows, cats, lookup, flows] = await Promise.all([
    summaryRows(session.user.id, from, to),
    listCategories(session.user.id),
    loadRateTable("mep", to),
    monthlyFlows(session.user.id, today),
  ]);
  const monthName = new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
  const s = await summarize(rows, lookup, "mep");
  const name = (id: string | null) => {
    const c = cats.find((x) => x.id === id);
    return c ? (locale === "es" ? c.nameEs : c.nameEn) : t("uncategorized");
  };
  const byCat = [...s.byCategory.entries()].sort((a, b) =>
    b[1].ars.expense.comparedTo(a[1].ars.expense),
  );
  const money = (v: { toFixed(): string }, cur: string) =>
    formatMoney(v.toFixed(), cur, locale);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <Link href="/transactions" className="text-sm underline">
          {t("back")}
        </Link>
      </div>
      <form method="get" className="flex gap-2">
        <Input
          type="month"
          name="month"
          defaultValue={month}
          className="w-44"
        />
        <Button type="submit">{t("show")}</Button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ["ARS", "ARS", s.ars],
            ["USD", t("usdMep"), s.usd],
          ] as const
        ).map(([cur, label, b]) => (
          <section key={cur} className="rounded-lg border p-4">
            <h2 className="mb-2 font-medium">{label}</h2>
            <dl className="grid grid-cols-2 gap-1 text-sm">
              <dt>{t("income")}</dt>
              <dd className="text-right">{money(b.income, cur)}</dd>
              <dt>{t("expenses")}</dt>
              <dd className="text-right">{money(b.expense, cur)}</dd>
              <dt className="font-medium">{t("net")}</dt>
              <dd className="text-right font-medium">
                {money(b.income.minus(b.expense), cur)}
              </dd>
            </dl>
          </section>
        ))}
      </div>
      {s.unconverted > 0 && (
        <p role="status" className="text-sm text-amber-600">
          {t("unconverted", { count: s.unconverted })}
        </p>
      )}

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="py-2">{t("category")}</th>
            <th className="text-right">{t("expenses")} ARS</th>
            <th className="text-right">{t("expenses")} USD</th>
            <th className="text-right">{t("income")} ARS</th>
            <th className="text-right">{t("income")} USD</th>
          </tr>
        </thead>
        <tbody>
          {byCat.map(([id, c]) => (
            <tr key={id ?? "none"} className="border-b">
              <td className="py-2">{name(id)}</td>
              <td className="text-right">{money(c.ars.expense, "ARS")}</td>
              <td className="text-right">{money(c.usd.expense, "USD")}</td>
              <td className="text-right">{money(c.ars.income, "ARS")}</td>
              <td className="text-right">{money(c.usd.income, "USD")}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">{t("savingsTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("savingsNote")}</p>
        {flows.some((f) => f.unconverted > 0) && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            {t("savingsUnconverted", {
              count: flows.reduce((n, f) => n + f.unconverted, 0),
              months: flows
                .filter((f) => f.unconverted > 0)
                .map((f) => f.month)
                .join(", "),
            })}
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2">{t("month")}</th>
                <th className="text-right">{t("income")}</th>
                <th className="text-right">{t("expenses")}</th>
                <th className="text-right">{t("saved")}</th>
                <th className="text-right">{t("savingsRate")}</th>
              </tr>
            </thead>
            <tbody>
              {[...flows].reverse().map(({ month: mo, usd }) => {
                const saved = usd.income.minus(usd.expense);
                const rate = savingsRate(usd.income, usd.expense);
                return (
                  <tr key={mo} className="border-b tabular-nums">
                    <td className="py-2">
                      <Link
                        href={{
                          pathname: "/transactions/summary",
                          query: { month: mo },
                        }}
                        className="hover:underline"
                      >
                        {monthName.format(new Date(`${mo}-01T00:00:00Z`))}
                      </Link>
                      {mo === currentMonth && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          {t("inProgress")}
                        </span>
                      )}
                    </td>
                    <td className="text-right">{money(usd.income, "USD")}</td>
                    <td className="text-right">{money(usd.expense, "USD")}</td>
                    <td
                      className={`text-right ${saved.isNegative() ? "text-red-600 dark:text-red-400" : ""}`}
                    >
                      {money(saved, "USD")}
                    </td>
                    <td className="text-right">
                      {rate
                        ? formatPercent(rate, locale).replace("+", "")
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
