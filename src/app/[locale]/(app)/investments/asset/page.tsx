import Decimal from "decimal.js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import { buildAgenda } from "@/lib/investments/asset-detail";
import { analyzeBond, remaining } from "@/lib/investments/bond-analytics";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import {
  cclOverMep,
  fxAdjFor,
  loadAsset,
} from "@/server/services/asset-detail";

export default async function AssetPage({
  params,
  searchParams,
}: PageProps<"/[locale]/investments/asset">) {
  const { locale } = await params;
  const sp = await searchParams;
  const symbol = (Array.isArray(sp.s) ? sp.s[0] : sp.s) ?? "";
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const key = symbol.trim();
  const t = await getTranslations("Investments");
  const ta = await getTranslations("Asset");
  const today = businessToday();
  const u = session.user as { baseCurrency?: string; stablecoinPeg?: boolean };

  const { holdings, received, bonds } = await loadAsset(
    session.user.id,
    today,
    u.baseCurrency === "USD_CCL" ? "USD_CCL" : "USD_MEP",
    key,
    u.stablecoinPeg,
  );
  if (!key || !holdings.length) notFound();

  const cur = holdings[0].currency;
  const money = (v: Decimal.Value, c = cur) =>
    formatMoney(new Decimal(v).toFixed(), c, locale);
  const num = (v: Decimal.Value, d = 2) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: d }).format(
      new Decimal(v).toNumber(),
    );
  const pct = (v: number) =>
    `${v >= 0 ? "+" : ""}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v)} %`;
  const day = (d: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    })
      .format(new Date(`${d}T00:00:00Z`))
      .replace(".", "");

  const first = holdings[0];
  const mixedCurrency = holdings.some((h) => h.currency !== cur);
  const totalBase = holdings.reduce(
    (s, h) => (h.baseValue ? s.plus(h.baseValue) : s),
    new Decimal(0),
  );
  const costBase = holdings.reduce(
    (s, h) => (h.baseCost ? s.plus(h.baseCost) : s),
    new Decimal(0),
  );
  const gain = totalBase.minus(costBase);
  const gainPct = costBase.gt(0) ? gain.div(costBase).times(100) : null;

  // Stocks, ETFs and CEDEARs are shown per underlying share, in USD: that is
  // the exposure that matters; the CEDEAR count and ratio stay as a gray note.
  const equity = holdings.every(
    (h) =>
      (h.type === "stock" || h.type === "etf" || h.type === "cedear") &&
      (h.type !== "cedear" || h.cedearRatio),
  );
  const sharesOf = (h: (typeof holdings)[number]) =>
    h.cedearRatio
      ? h.position.quantity.div(h.cedearRatio)
      : h.position.quantity;
  const totalShares = holdings.reduce(
    (n, h) => n.plus(sharesOf(h)),
    new Decimal(0),
  );

  // The schedule is per listing; it is only added up across accounts of one.
  const bySymbol = new Map<string, typeof holdings>();
  for (const h of holdings)
    bySymbol.set(h.symbol, [...(bySymbol.get(h.symbol) ?? []), h]);
  const schedules = [...bySymbol.entries()]
    .map(([sym, hs]) => ({
      sym,
      currency: hs[0].currency,
      rows: buildAgenda(hs.flatMap((h) => h.payments)),
    }))
    .filter((s) => s.rows.length);
  const next = schedules
    .flatMap((s) => s.rows.map((r) => ({ ...r, sym: s.sym, c: s.currency })))
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  // Fact sheet and yield figures for the first listing that has a schedule.
  const bondHolding = holdings.find(
    (h) => (bonds.get(h.instrumentId)?.flows.length ?? 0) > 0,
  );
  const bond = bondHolding ? bonds.get(bondHolding.instrumentId)! : null;
  const ccl = await cclOverMep(today);
  const an =
    bondHolding && bond
      ? analyzeBond(
          bond.flows,
          bondHolding.price ? Number(bondHolding.price) : null,
          today,
          fxAdjFor(bond.meta, bondHolding.currency, ccl),
          typeof bond.meta.issueDate === "string" ? bond.meta.issueDate : null,
        )
      : null;
  const meta = (k: string) =>
    typeof bond?.meta[k] === "string" ? (bond.meta[k] as string) : null;
  const left = an ? remaining(today, an.maturity) : null;
  const fact: [string, string | null][] = an
    ? [
        [ta("issueDate"), meta("issueDate") ? day(meta("issueDate")!) : null],
        [
          ta("maturity"),
          `${day(an.maturity)} · ${ta("remaining", { months: left!.months, days: left!.days })}`,
        ],
        [ta("issuer"), meta("issuer")],
        [ta("issuerType"), meta("issuerType")],
        [ta("country"), meta("country")],
        [ta("law"), meta("law")],
        [ta("paymentCurrency"), meta("paymentCurrency")],
      ]
    : [];
  const tech: [string, string | null][] = an
    ? [
        [
          ta("annualRate"),
          meta("coupon") ?? bond?.meta.coupon?.toString() ?? null,
        ],
        [ta("residual"), `${num(an.residual)} %`],
        [ta("accrued"), num(an.accrued, 4)],
        [ta("technicalValue"), num(an.technicalValue, 4)],
        [ta("parity"), an.parity ? `${num(an.parity)} %` : null],
        [
          ta("ytm"),
          an.yieldToMaturity !== null
            ? `${num(an.yieldToMaturity * 100)} %`
            : null,
        ],
        [
          ta("duration"),
          an.modifiedDuration !== null ? num(an.modifiedDuration) : null,
        ],
      ]
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/investments"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {t("nav.holdings")}
        </Link>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">
          {key.toUpperCase()}{" "}
          <span className="text-lg font-normal text-muted-foreground">
            {first.name.replace(/\s*\(CEDEAR\)\s*$/i, "")}
          </span>
        </h1>
        <p className="text-sm text-muted-foreground">
          {[...new Set(holdings.map((h) => h.symbol))]
            .map((sym) => {
              const h = holdings.find((x) => x.symbol === sym)!;
              const label = `${ta(`typeOne.${h.type}`)} ${sym}`;
              return h.cedearRatio
                ? `${label} (${ta("ratio", { ratio: num(h.cedearRatio) })})`
                : label;
            })
            .join(" · ")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={ta("value")} value={money(totalBase, "USD")} />
        <Tile
          label={ta("result")}
          value={gainPct ? pct(gainPct.toNumber()) : "—"}
          sub={money(gain, "USD")}
          tone={gain.gte(0) ? "up" : "down"}
        />
        <Tile
          label={ta("positions")}
          value={String(holdings.length)}
          sub={[...new Set(holdings.map((h) => h.accountName))].join(", ")}
        />
        <Tile
          label={ta("nextPayment")}
          value={next ? money(next.total, next.c) : "—"}
          sub={next ? `${day(next.date)} · ${next.sym}` : ta("noSchedule")}
        />
      </div>
      {!equity && (mixedCurrency || cur !== "USD") ? (
        <p className="-mt-3 text-xs text-muted-foreground">{ta("baseNote")}</p>
      ) : null}

      {an && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{ta("bondData")}</h2>
          <div className="grid gap-6 rounded-lg border p-4 md:grid-cols-2">
            {[
              [ta("issuance"), fact],
              [ta("technical"), tech],
            ].map(([title, rows]) => (
              <dl
                key={title as string}
                className="flex flex-col gap-1.5 text-sm"
              >
                <dt className="mb-1 font-medium">{title as string}</dt>
                {(rows as [string, string | null][])
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <span className="text-muted-foreground">{k}</span>
                      <span className="text-right font-medium tabular-nums">
                        {v}
                      </span>
                    </div>
                  ))}
              </dl>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {ta("bondNote", { currency: bondHolding!.currency })}
          </p>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">{ta("positionsTitle")}</h2>
        <div className="overflow-x-auto">
          {equity ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left [&>th]:px-2 [&>th]:py-1">
                  <th>{ta("account")}</th>
                  <th className="text-right">{ta("shares")}</th>
                  <th className="text-right">{t("avgCost")}</th>
                  <th className="text-right">{t("price")}</th>
                  <th className="text-right">{t("value")}</th>
                  <th className="text-right">{t("unrealized")}</th>
                </tr>
              </thead>
              <tbody>
                {holdings.map((h) => {
                  const sh = sharesOf(h);
                  const v = h.baseValue ?? new Decimal(0);
                  const c = h.baseCost ?? new Decimal(0);
                  return (
                    <tr
                      key={`${h.accountId}-${h.instrumentId}`}
                      className="odd:bg-muted/40 [&>td]:px-2 [&>td]:py-1.5"
                    >
                      <td>{h.accountName}</td>
                      <td className="text-right tabular-nums">
                        {num(sh, 4)}
                        {h.cedearRatio && (
                          <span className="block text-xs text-muted-foreground">
                            {ta("cedearNote", {
                              qty: num(h.position.quantity, 8),
                            })}
                          </span>
                        )}
                      </td>
                      <td className="text-right tabular-nums">
                        {sh.gt(0) ? money(c.div(sh), "USD") : "—"}
                      </td>
                      <td className="text-right tabular-nums">
                        {sh.gt(0) ? money(v.div(sh), "USD") : "—"}
                      </td>
                      <td className="text-right tabular-nums">
                        {money(v, "USD")}
                      </td>
                      <td
                        className={`text-right tabular-nums ${v.gte(c) ? "text-green-600" : "text-red-600"}`}
                      >
                        {money(v.minus(c), "USD")}
                        {c.gt(0) && (
                          <span className="block text-xs">
                            {pct(v.minus(c).div(c).times(100).toNumber())}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {holdings.length > 1 && (
                  <tr className="border-t font-medium [&>td]:px-2 [&>td]:py-1.5">
                    <td>{ta("total")}</td>
                    <td className="text-right tabular-nums">
                      {num(totalShares, 4)}
                    </td>
                    <td className="text-right tabular-nums">
                      {totalShares.gt(0)
                        ? money(costBase.div(totalShares), "USD")
                        : "—"}
                    </td>
                    <td className="text-right tabular-nums">
                      {totalShares.gt(0)
                        ? money(totalBase.div(totalShares), "USD")
                        : "—"}
                    </td>
                    <td className="text-right tabular-nums">
                      {money(totalBase, "USD")}
                    </td>
                    <td
                      className={`text-right tabular-nums ${gain.gte(0) ? "text-green-600" : "text-red-600"}`}
                    >
                      {money(gain, "USD")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left [&>th]:px-2 [&>th]:py-1">
                  <th>{ta("account")}</th>
                  <th className="text-right">{t("quantity")}</th>
                  <th className="text-right">{t("avgCost")}</th>
                  <th className="text-right">{t("price")}</th>
                  <th className="text-right">{t("value")}</th>
                  <th className="text-right">{t("unrealized")}</th>
                </tr>
              </thead>
              <tbody>
                {holdings.map((h) => (
                  <tr
                    key={`${h.accountId}-${h.instrumentId}`}
                    className="odd:bg-muted/40 [&>td]:px-2 [&>td]:py-1.5"
                  >
                    <td>
                      {h.accountName}{" "}
                      <span className="text-xs text-muted-foreground">
                        {h.symbol}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">
                      {num(h.position.quantity, 8)}
                      {h.cedearRatio && (
                        <span className="block text-xs text-muted-foreground">
                          {ta("sharesEq", {
                            n: num(h.position.quantity.div(h.cedearRatio)),
                            ratio: num(h.cedearRatio),
                          })}
                        </span>
                      )}
                    </td>
                    <td className="text-right tabular-nums">
                      {money(h.position.avgCost, h.currency)}
                    </td>
                    <td className="text-right tabular-nums">
                      {h.price ? money(h.price, h.currency) : "—"}
                    </td>
                    <td className="text-right tabular-nums">
                      {h.marketValue ? money(h.marketValue, h.currency) : "—"}
                    </td>
                    <td
                      className={`text-right tabular-nums ${h.unrealized?.gte(0) ? "text-green-600" : "text-red-600"}`}
                    >
                      {h.unrealized ? money(h.unrealized, h.currency) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">{ta("agenda")}</h2>
        {schedules.length === 0 ? (
          <p className="text-muted-foreground">{ta("noSchedule")}</p>
        ) : (
          schedules.map((s) => (
            <div key={s.sym} className="overflow-x-auto">
              {schedules.length > 1 && (
                <h3 className="mb-1 text-sm font-medium text-muted-foreground">
                  {s.sym}
                </h3>
              )}
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left [&>th]:px-2 [&>th]:py-1">
                    <th>{ta("date")}</th>
                    <th className="text-right">{ta("interest")}</th>
                    <th className="text-right">{ta("capital")}</th>
                    <th className="text-right">{ta("total")}</th>
                    <th className="text-right">{ta("cumulative")}</th>
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r) => (
                    <tr
                      key={r.date}
                      className="odd:bg-muted/40 [&>td]:px-2 [&>td]:py-1.5"
                    >
                      <td>{day(r.date)}</td>
                      <td className="text-right tabular-nums">
                        {r.interest.gt(0) ? money(r.interest, s.currency) : "—"}
                      </td>
                      <td className="text-right tabular-nums">
                        {r.amortization.gt(0)
                          ? money(r.amortization, s.currency)
                          : "—"}
                      </td>
                      <td className="text-right font-medium tabular-nums">
                        {money(r.total, s.currency)}
                      </td>
                      <td className="text-right text-muted-foreground tabular-nums">
                        {money(r.cumulative, s.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}
      </section>

      {received.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{ta("received")}</h2>
          <table className="w-full text-sm">
            <tbody>
              {received.map((r, i) => (
                <tr
                  key={i}
                  className="odd:bg-muted/40 [&>td]:px-2 [&>td]:py-1.5"
                >
                  <td>{day(r.date)}</td>
                  <td className="text-muted-foreground">
                    {r.accountName} · {r.symbol}
                  </td>
                  <td>{ta(`kind.${r.type}`)}</td>
                  <td className="text-right tabular-nums">
                    {money(r.amount, r.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "up" | "down";
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={`text-xl font-semibold tabular-nums ${tone === "up" ? "text-green-600" : tone === "down" ? "text-red-600" : ""}`}
      >
        {value}
      </div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
