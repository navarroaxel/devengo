import Decimal from "decimal.js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { businessToday, monthRange } from "@/lib/dates";
import { nextMonths, projectMonths } from "@/lib/income-projection";
import { formatMoney } from "@/lib/money";
import { netWorthAt } from "@/lib/networth";
import { baseTarget } from "@/lib/schemas/settings";
import { requireSession } from "@/server/auth";
import { convert } from "@/server/services/fx";
import { loadRateTable } from "@/server/services/fx-db";
import {
  incomeHistory,
  incomePlans,
  investmentSnapshot,
} from "@/server/services/income";
import { listCategories } from "@/server/services/reference";
import { loadNwData } from "@/server/services/networth";
import { summarize } from "@/server/services/summary";
import { summaryRows } from "@/server/services/transactions";
import { IncomeCharts } from "./income-charts";

const HORIZON = 10;
const HISTORY = 6;
const DEFAULT_INVEST_USD = 1500;

export default async function IncomePage({
  params,
  searchParams,
}: PageProps<"/[locale]/income">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Income");
  const today = businessToday();
  const sp = await searchParams;

  const asked = Array.isArray(sp.cur) ? sp.cur[0] : sp.cur;
  const cur: "ARS" | "USD" =
    asked === "usd"
      ? "USD"
      : asked === "ars"
        ? "ARS"
        : baseTarget(
            (session.user as { baseCurrency?: string }).baseCurrency ?? "ARS",
          ).currency;
  const rawInvest = Array.isArray(sp.invest) ? sp.invest[0] : sp.invest;
  const investUsd = /^\d+([.,]\d{1,2})?$/.test(rawInvest ?? "")
    ? new Decimal(rawInvest!.replace(",", "."))
    : new Decimal(DEFAULT_INVEST_USD);

  const rawTax = Array.isArray(sp.tax) ? sp.tax[0] : sp.tax;
  const taxOverride = /^\d+([.,]\d{1,2})?$/.test(rawTax ?? "")
    ? new Decimal(rawTax!.replace(",", "."))
    : undefined;

  const rates = await loadRateTable("mep", today);
  const mepNow = await convert(1, "USD", "ARS", today, "mep", rates);
  const thisMonth = today.slice(0, 7);
  const future = nextMonths(thisMonth, HORIZON);
  // Real months end before the current one, which is still being projected.
  const past = pastMonths(thisMonth, HISTORY + 1).slice(0, -1);

  const [history, { plans, salaryRate }, snap, nwData] = await Promise.all([
    incomeHistory(userId, today, past),
    incomePlans(userId, mepNow, taxOverride),
    investmentSnapshot(userId, today, mepNow, future),
    loadNwData(userId, today),
  ]);
  const nw = await netWorthAt(nwData, today);

  // Next year's net result: planned income against this year's spending. The
  // spending is the average of the months already closed (the current one is
  // partial), in USD at each day's MEP, scaled to 12 months and valued at
  // today's rate so it lines up with the constant-FX income projection.
  const year = Number(today.slice(0, 4));
  const closed = Number(today.slice(5, 7)) - 1;
  const baseYear = closed > 0 ? year : year - 1;
  const baseMonths = closed > 0 ? closed : 12;
  const spent = await summarize(
    await summaryRows(
      userId,
      `${baseYear}-01-01`,
      monthRange(`${baseYear}-${String(baseMonths).padStart(2, "0")}`).to,
    ),
    rates,
    "mep",
  );
  const nextYear = baseYear + 1;
  const nextYearMonths = nextMonths(`${nextYear}-01`, 12);
  // Take-home income: salary after contributions and income tax, invoices as is.
  const sumPlans = (net: boolean) =>
    nextYearMonths.reduce(
      (total, m) =>
        plans
          .filter((p) => m >= p.startMonth)
          .reduce(
            (s, p) =>
              s.plus(net ? (p.netMonthlyArs ?? p.monthlyArs) : p.monthlyArs),
            total,
          ),
      new Decimal(0),
    );
  const nextYearIncome = sumPlans(true);
  const nextYearGross = sumPlans(false);
  // Categories marked as investment (e.g. building work) are not spending.
  const investmentIds = new Set(
    (await listCategories(userId))
      .filter((c) => c.isInvestment)
      .map((c) => c.id),
  );
  const investmentUsd = [...spent.byCategory]
    .filter(([id]) => id && investmentIds.has(id))
    .reduce((s, [, b]) => s.plus(b.usd.expense), new Decimal(0));
  const nextYearSpending = spent.usd.expense
    .minus(investmentUsd)
    .div(baseMonths)
    .mul(12)
    .mul(mepNow);
  const excludedYearly = investmentUsd.div(baseMonths).mul(12).mul(mepNow);
  const nextYearNet = nextYearIncome.minus(nextYearSpending);

  // Invested capital today: everything except cash and debts.
  const startingArs = Object.entries(nw.byType)
    .filter(([k]) => k !== "cash" && k !== "debt")
    .reduce((s, [, v]) => s.plus(v.ars), new Decimal(0));

  const projection = projectMonths({
    months: future,
    plans,
    investedMonthly: investUsd.mul(mepNow),
    bondInterestByMonth: snap.interest,
    startingCapital: startingArs,
  });

  // The projection is in ARS at today's rates; USD view divides by the same rate.
  const view = (ars: Decimal) => (cur === "ARS" ? ars : ars.div(mepNow));
  const money = (v: Decimal.Value) => formatMoney(v, cur, locale);
  const monthLabel = (m: string) =>
    new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    })
      .format(new Date(`${m}-01T00:00:00Z`))
      .replace(".", "");

  const pickHist = (h: (typeof history)[number], s: "salary" | "billing") =>
    (cur === "ARS" ? h.ars : h.usd)[s];
  const actual = history.filter((h) => h.month < thisMonth);
  const avgActual = actual.length
    ? actual
        .reduce(
          (s, h) => s.plus(pickHist(h, "salary")).plus(pickHist(h, "billing")),
          new Decimal(0),
        )
        .div(actual.length)
    : new Decimal(0);
  const totalIncome = projection.reduce(
    (s, p) => s.plus(p.income),
    new Decimal(0),
  );
  const totalInvested = projection.reduce(
    (s, p) => s.plus(p.invested),
    new Decimal(0),
  );
  const last = projection.at(-1)!;

  const chartIncome = [
    ...history.map((h) => ({
      label: monthLabel(h.month),
      salary: pickHist(h, "salary").toNumber(),
      billing: pickHist(h, "billing").toNumber(),
      projected: false,
    })),
    ...projection.map((p) => ({
      label: monthLabel(p.month),
      salary: view(p.bySource.salary).toNumber(),
      billing: view(p.bySource.billing).toNumber(),
      projected: true,
    })),
  ];
  const chartCapital = [
    { label: t("today"), capital: view(startingArs).toNumber() },
    ...projection.map((p) => ({
      label: monthLabel(p.month),
      capital: view(p.capital).toNumber(),
    })),
  ];
  const variableNow = view(snap.variableUsd.mul(mepNow)).toNumber();
  const stableNow = view(snap.stableUsd.mul(mepNow)).toNumber();

  const tiles: [string, string, string?][] = [
    [t("avgIncome", { months: actual.length }), money(avgActual.toFixed(0))],
    [
      t("projectedIncome", { months: HORIZON }),
      money(view(totalIncome).toFixed(0)),
    ],
    [
      t("investedTotal", { months: HORIZON }),
      money(view(totalInvested).toFixed(0)),
      t("investedPerMonth", { amount: formatMoney(investUsd, "USD", locale) }),
    ],
    [
      t("capitalEnd"),
      money(view(last.capital).toFixed(0)),
      t("capitalNow", { amount: money(view(startingArs).toFixed(0)) }),
    ],
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <div className="flex gap-1 rounded-lg border p-0.5 text-sm">
          {(["ARS", "USD"] as const).map((c) => (
            <Link
              key={c}
              href={{
                pathname: "/income",
                query: {
                  cur: c.toLowerCase(),
                  invest: investUsd.toFixed(),
                  ...(taxOverride ? { tax: taxOverride.toFixed() } : {}),
                },
              }}
              className={`rounded-md px-3 py-1 ${cur === c ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {c}
            </Link>
          ))}
        </div>
      </div>

      <form className="flex flex-wrap items-center gap-2 text-sm">
        <input type="hidden" name="cur" value={cur.toLowerCase()} />
        <label htmlFor="invest" className="text-muted-foreground">
          {t("investLabel")}
        </label>
        <input
          id="invest"
          name="invest"
          inputMode="decimal"
          defaultValue={investUsd.toFixed()}
          className="h-8 w-28 rounded-lg border border-input bg-transparent px-2.5 text-right tabular-nums"
        />
        <span className="text-muted-foreground">USD</span>
        <label htmlFor="tax" className="ml-3 text-muted-foreground">
          {t("taxLabel")}
        </label>
        <input
          id="tax"
          name="tax"
          inputMode="decimal"
          defaultValue={taxOverride?.toFixed() ?? ""}
          placeholder={t("taxDefault")}
          className="h-8 w-32 rounded-lg border border-input bg-transparent px-2.5 text-right tabular-nums"
        />
        <span className="text-muted-foreground">ARS</span>
        <button
          type="submit"
          className="h-8 rounded-lg border px-3 hover:bg-muted"
        >
          {t("update")}
        </button>
      </form>

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([label, value, hint]) => (
          <div key={label} className="rounded-xl border bg-card p-5">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {value}
            </dd>
            {hint && (
              <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
            )}
          </div>
        ))}
      </dl>

      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-semibold">
          {t("netTitle", { year: nextYear })}
        </h2>
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">{t("netIncome")}</dt>
            <dd className="text-2xl font-semibold tabular-nums">
              {money(view(nextYearIncome).toFixed(0))}
            </dd>
            <p className="text-xs text-muted-foreground">
              {t("netGross", { amount: money(view(nextYearGross).toFixed(0)) })}
            </p>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">
              {t("netSpending", { year: baseYear })}
            </dt>
            <dd className="text-2xl font-semibold tabular-nums">
              {money(view(nextYearSpending).toFixed(0))}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("netResult")}</dt>
            <dd
              className={`text-2xl font-semibold tabular-nums ${nextYearNet.gte(0) ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
            >
              {money(view(nextYearNet).toFixed(0))}
            </dd>
            <p className="text-xs text-muted-foreground">
              {t("netPerMonth", {
                amount: money(view(nextYearNet.div(12)).toFixed(0)),
              })}
            </p>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          {t("netNote", { months: baseMonths, year: baseYear })}
        </p>
        {excludedYearly.gt(0) && (
          <p className="mt-1 text-xs text-muted-foreground">
            {t("netExcluded", {
              amount: money(view(excludedYearly).toFixed(0)),
            })}
          </p>
        )}
      </section>

      <IncomeCharts
        income={chartIncome}
        capital={chartCapital}
        variableNow={variableNow}
        stableNow={stableNow}
        currency={cur}
        locale={locale}
        labels={{
          salary: t("salary"),
          billing: t("billing"),
          projected: t("projectedLegend"),
          incomeTitle: t("incomeChart"),
          capitalTitle: t("capitalChart"),
          capital: t("capital"),
          variable: t("variableNow"),
          stable: t("stableNow"),
        }}
      />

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
                <th className="py-1 pr-3 text-right font-normal">
                  {t("left")}
                </th>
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
          {t("assumptions", {
            salaryRate: salaryRate.toFixed(0),
            mep: mepNow.toFixed(0),
          })}
        </p>
      </section>
    </div>
  );
}

/** `n` months ending at (and including) `to`, oldest first. */
function pastMonths(to: string, n: number): string[] {
  const [y, m] = to.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}
