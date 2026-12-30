import Decimal from "decimal.js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { decimalParam, displayCurrency } from "@/lib/display-currency";
import { businessToday } from "@/lib/dates";
import { historyMonths } from "@/lib/income-history";
import {
  monthSettled,
  nextMonths,
  pastMonths,
  projectMonths,
} from "@/lib/income-projection";
import { formatMoney } from "@/lib/money";
import { netWorthAt } from "@/lib/networth";
import { requireSession } from "@/server/auth";
import { convert } from "@/server/services/fx";
import { loadRateTable } from "@/server/services/fx-db";
import {
  firstIncomeMonth,
  incomeHistory,
  incomePlans,
  investmentSnapshot,
} from "@/server/services/income";
import { loadNwData } from "@/server/services/networth";
import { nextYearResult } from "@/server/services/income-estimate";
import { HistoryTable } from "./history-table";
import { IncomeCharts } from "./income-charts";
import { NetResult } from "./net-result";
import { ProjectionTable } from "./projection-table";
import { AmountInput } from "@/components/amount-input";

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

  // ?cur= overrides the saved display currency for this view only.
  const cur = displayCurrency(
    sp.cur,
    (session.user as { baseCurrency?: string }).baseCurrency ?? "ARS",
  );
  const investUsd = decimalParam(sp.invest) ?? new Decimal(DEFAULT_INVEST_USD);
  const taxOverride = decimalParam(sp.tax);

  const rates = await loadRateTable("mep", today);
  const mepNow = await convert(1, "USD", "ARS", today, "mep", rates);
  const thisMonth = today.slice(0, 7);
  // One extra month so the projection can start next month when this one is done.
  const horizon = nextMonths(thisMonth, HORIZON + 1);
  // Real months end before the current one, which is still being projected.
  const past = pastMonths(thisMonth, HISTORY + 1).slice(0, -1);
  // One query feeds the chart (last six closed months) and the history table,
  // which holds every month and lets the browser pick the range.
  const firstMonth = await firstIncomeMonth(userId);
  const tableMonths = historyMonths("all", thisMonth, firstMonth);

  const [fullHistory, { plans, salaryRate, salaryRateFromPay }, snap, nwData] =
    await Promise.all([
      incomeHistory(userId, today, tableMonths),
      incomePlans(userId, mepNow, taxOverride),
      investmentSnapshot(userId, today, mepNow, horizon),
      loadNwData(userId, today),
    ]);
  const nw = await netWorthAt(nwData, today);

  // This month is projected until its pay and invoice have arrived; after
  // that it is real income (shown in the history) and the projection starts
  // with the next month.
  const plannedNow = projectMonths({
    months: [thisMonth],
    plans,
    investedMonthly: 0,
    bondInterestByMonth: new Map(),
    startingCapital: 0,
  })[0].bySource;
  const receivedNow = fullHistory.find((h) => h.month === thisMonth)?.ars;
  const settled = !!receivedNow && monthSettled(plannedNow, receivedNow);
  const future = settled ? horizon.slice(1) : horizon.slice(0, HORIZON);

  const result = await nextYearResult(userId, today, rates, plans, mepNow);

  // Invested capital today: everything except cash, debts and receivables.
  const startingArs = Object.entries(nw.byType)
    .filter(([k]) => k !== "cash" && k !== "debt" && k !== "receivable")
    .reduce((s, [, v]) => s.plus(v.ars), new Decimal(0));

  // A coupon still due this month is not in today's holdings; when the month
  // is dropped from the projection it would otherwise be lost.
  const dueThisMonth = settled
    ? (snap.interest.get(thisMonth) ?? new Decimal(0))
    : new Decimal(0);

  const projection = projectMonths({
    months: future,
    plans,
    investedMonthly: investUsd.mul(mepNow),
    bondInterestByMonth: snap.interest,
    startingCapital: startingArs.plus(dueThisMonth),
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

  const pickHist = (h: (typeof fullHistory)[number], s: "salary" | "billing") =>
    (cur === "ARS" ? h.ars : h.usd)[s];
  const history = fullHistory.filter(
    (h) => past.includes(h.month) || (settled && h.month === thisMonth),
  );
  // The chart is padded to six months; the table starts at the first income.
  const tableRows = fullHistory
    .filter((h) => !!firstMonth && h.month >= firstMonth)
    .map((h) => ({
      month: h.month,
      salary: pickHist(h, "salary").toFixed(),
      billing: pickHist(h, "billing").toFixed(),
    }));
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
        <AmountInput
          key={investUsd.toFixed()}
          id="invest"
          name="invest"
          defaultValue={investUsd.toFixed()}
          className="h-8 w-28 rounded-lg border border-input bg-transparent px-2.5 text-right tabular-nums"
        />
        <span className="text-muted-foreground">USD</span>
        <label htmlFor="tax" className="ml-3 text-muted-foreground">
          {t("taxLabel")}
        </label>
        <AmountInput
          key={taxOverride?.toFixed() ?? "none"}
          id="tax"
          name="tax"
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

      <NetResult result={result} view={view} money={money} />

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

      <HistoryTable
        rows={tableRows}
        thisMonth={thisMonth}
        currency={cur}
        locale={locale}
      />

      <ProjectionTable
        projection={projection}
        view={view}
        money={money}
        monthLabel={monthLabel}
        salaryRate={salaryRateFromPay ? salaryRate.toFixed(0) : null}
        mep={mepNow.toFixed(0)}
      />
    </div>
  );
}
