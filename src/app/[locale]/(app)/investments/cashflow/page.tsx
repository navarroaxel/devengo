import Decimal from "decimal.js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvestmentsNav } from "@/components/investments-nav";
import { Link } from "@/i18n/navigation";
import { addDays } from "@/lib/bills/recurrence";
import { businessToday } from "@/lib/dates";
import { groupByMonth, type CashEvent } from "@/lib/investments/cash-calendar";
import { formatMoney } from "@/lib/money";
import { baseTarget } from "@/lib/schemas/settings";
import { requireSession } from "@/server/auth";
import { loadCashEvents } from "@/server/services/cash-calendar";
import { convert } from "@/server/services/fx";
import { loadRateTable } from "@/server/services/fx-db";
import { CashflowChart } from "./cashflow-chart";

const RANGES = [6, 12, 24, 0] as const; // 0 = everything scheduled

export default async function CashflowPage({
  params,
  searchParams,
}: PageProps<"/[locale]/investments/cashflow">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Investments");
  const tc = await getTranslations("Cashflow");
  const today = businessToday();
  const sp = await searchParams;

  const u = session.user as { baseCurrency?: string };
  const asked = Array.isArray(sp.cur) ? sp.cur[0] : sp.cur;
  const cur: "ARS" | "USD" =
    asked === "usd"
      ? "USD"
      : asked === "ars"
        ? "ARS"
        : baseTarget(u.baseCurrency ?? "ARS").currency;
  const rawMonths = Number(Array.isArray(sp.months) ? sp.months[0] : sp.months);
  const months = (RANGES as readonly number[]).includes(rawMonths)
    ? rawMonths
    : 12;
  // Earn deposits are the crypto part; `?crypto=0` hides them.
  const showCrypto =
    (Array.isArray(sp.crypto) ? sp.crypto[0] : sp.crypto) !== "0";
  const until = months === 0 ? "2099-12-31" : addDays(today, months * 30);

  const [allEvents, rates] = await Promise.all([
    loadCashEvents(session.user.id, today, until, u.baseCurrency ?? "ARS"),
    loadRateTable("mep", today),
  ]);
  const events = showCrypto
    ? allEvents
    : allEvents.filter((e) => e.kind !== "earn");
  const mep = await convert(1, "USD", "ARS", today, "mep", rates);

  // Today's MEP for every conversion: future payments have no rate yet.
  const toDisplay = (e: CashEvent): Decimal => {
    const isUsd = e.currency !== "ARS";
    if (cur === "ARS") return isUsd ? e.amount.mul(mep) : e.amount;
    return isUsd ? e.amount : e.amount.div(mep);
  };
  const money = (v: Decimal.Value) => formatMoney(v, cur, locale);
  const groups = groupByMonth(events, toDisplay);

  const monthLabel = (m: string) =>
    new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    })
      .format(new Date(`${m}-01T00:00:00Z`))
      .replace(".", "");
  const dayLabel = (d: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
      .format(new Date(`${d}T00:00:00Z`))
      .replace(".", "");
  const kindLabel = (k: CashEvent["kind"]) =>
    ({
      interest: t("interest"),
      amortization: t("amortization"),
      earn: tc("earn"),
    })[k];

  const within = (days: number) => {
    const end = addDays(today, days);
    return events
      .filter((e) => e.date <= end)
      .reduce((s, e) => s.plus(toDisplay(e)), new Decimal(0));
  };
  const total = events.reduce((s, e) => s.plus(toDisplay(e)), new Decimal(0));
  // Earn interest is daily, so it would always be "tomorrow": bonds only.
  const bondOnly = events.filter((e) => e.kind !== "earn");
  const next = [...bondOnly].sort((a, b) => a.date.localeCompare(b.date))[0];
  const nextDay = next?.date;
  const nextTotal = nextDay
    ? bondOnly
        .filter((e) => e.date === nextDay)
        .reduce((s, e) => s.plus(toDisplay(e)), new Decimal(0))
    : null;

  const tiles: [string, string, string?][] = [
    [
      tc("nextPayment"),
      nextTotal ? money(nextTotal.toFixed(0)) : "—",
      nextDay
        ? `${dayLabel(nextDay)} · ${[...new Set(bondOnly.filter((e) => e.date === nextDay).map((e) => e.symbol))].join(", ")}`
        : undefined,
    ],
    [tc("next30"), money(within(30).toFixed(0))],
    [tc("next90"), money(within(90).toFixed(0))],
    [
      months === 0 ? tc("allScheduled") : tc("inRange", { months }),
      money(total.toFixed(0)),
    ],
  ];

  const query = (extra: Record<string, string>) => ({
    cur: cur.toLowerCase(),
    months: String(months),
    crypto: showCrypto ? "1" : "0",
    ...extra,
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <div className="flex gap-1 rounded-lg border p-0.5 text-sm">
          {(["ARS", "USD"] as const).map((c) => (
            <Link
              key={c}
              href={{
                pathname: "/investments/cashflow",
                query: query({ cur: c.toLowerCase() }),
              }}
              className={`rounded-md px-3 py-1 ${cur === c ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {c}
            </Link>
          ))}
        </div>
      </div>
      <InvestmentsNav active="cashflow" />

      <div className="flex flex-wrap items-center gap-1 text-sm">
        <span className="mr-1 text-muted-foreground">{tc("range")}</span>
        {RANGES.map((m) => (
          <Link
            key={m}
            href={{
              pathname: "/investments/cashflow",
              query: query({ months: String(m) }),
            }}
            className={`rounded-md px-3 py-1 ${months === m ? "bg-accent font-medium" : "text-muted-foreground"}`}
          >
            {m === 0 ? tc("all") : tc("months", { months: m })}
          </Link>
        ))}
      </div>

      <Link
        href={{
          pathname: "/investments/cashflow",
          query: query({ crypto: showCrypto ? "0" : "1" }),
        }}
        role="switch"
        aria-checked={showCrypto}
        className="flex w-fit items-center gap-2 text-sm"
      >
        <span
          aria-hidden
          className={`relative inline-block h-5 w-9 rounded-full transition-colors ${showCrypto ? "bg-primary" : "bg-muted"}`}
        >
          <span
            className={`absolute top-0.5 size-4 rounded-full bg-white transition-all ${showCrypto ? "left-[18px]" : "left-0.5"}`}
          />
        </span>
        {tc("crypto")}
      </Link>

      {events.length === 0 ? (
        <p className="text-muted-foreground">{tc("empty")}</p>
      ) : (
        <>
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
            <h2 className="mb-3 font-semibold">{tc("chartTitle")}</h2>
            <CashflowChart
              data={groups.map((g) => ({
                label: monthLabel(g.month),
                interest: g.byKind.interest.toNumber(),
                amortization: g.byKind.amortization.toNumber(),
                earn: g.byKind.earn.toNumber(),
              }))}
              currency={cur}
              locale={locale}
              labels={{
                interest: t("interest"),
                amortization: t("amortization"),
                earn: tc("earn"),
              }}
            />
          </section>

          <div className="flex flex-col gap-4">
            {groups.map((g) => (
              <section key={g.month} className="rounded-xl border bg-card p-5">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h3 className="font-semibold capitalize">
                    {monthLabel(g.month)}
                  </h3>
                  <span className="font-semibold tabular-nums">
                    {money(g.total.toFixed(0))}
                  </span>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {g.events.map((e, i) => (
                      <tr
                        key={`${e.date}-${e.symbol}-${e.kind}-${i}`}
                        className="odd:bg-muted/40 [&>td]:py-1.5 [&>td:first-child]:rounded-l-md [&>td:first-child]:pl-2 [&>td:last-child]:rounded-r-md [&>td:last-child]:pr-2"
                      >
                        <td className="w-20 text-muted-foreground">
                          {e.kind === "earn" ? "" : dayLabel(e.date)}
                        </td>
                        <td className="font-medium">
                          {e.symbol}
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            {e.accountName}
                          </span>
                        </td>
                        <td className="text-muted-foreground">
                          {kindLabel(e.kind)}
                          {e.count && e.count > 1 ? (
                            <span className="ml-1 text-xs">
                              · {tc("payments", { count: e.count })}
                            </span>
                          ) : null}
                        </td>
                        <td className="text-right tabular-nums">
                          {formatMoney(e.amount.toFixed(), e.currency, locale)}
                        </td>
                        <td className="w-28 text-right text-muted-foreground tabular-nums">
                          {e.currency === cur
                            ? ""
                            : money(toDisplay(e).toFixed(0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {tc("note", { mep: mep.toFixed(0) })}
          </p>
        </>
      )}
    </div>
  );
}
