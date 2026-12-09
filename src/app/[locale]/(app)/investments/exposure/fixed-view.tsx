import Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { addDays } from "@/lib/bills/recurrence";
import { analyzeBond } from "@/lib/investments/bond-analytics";
import {
  summarizeFixedIncome,
  type Bucket,
  type FixedRow,
} from "@/lib/investments/fixed-income";
import { formatMoney } from "@/lib/money";
import {
  cclOverMep,
  fxAdjFor,
  loadBondData,
} from "@/server/services/asset-detail";
import { getHoldings } from "@/server/services/investments";

const FIXED = new Set(["bond", "on", "lecap", "boncap"]);

/** Bonds and ONs: yield, duration, expected interest and how the book splits. */
export async function FixedView({
  userId,
  today,
  cur,
  baseCode,
  locale,
}: {
  userId: string;
  today: string;
  cur: "ARS" | "USD";
  baseCode: string;
  locale: string;
}) {
  const t = await getTranslations("Investments");
  const te = await getTranslations("Exposure");
  const { groups } = await getHoldings(userId, today, baseCode, {});
  const holdings = groups
    .flatMap((g) => g.types.flatMap((ty) => ty.rows))
    .filter((h) => FIXED.has(h.type) && h.baseValue);
  const bonds = await loadBondData([
    ...new Set(holdings.map((h) => h.instrumentId)),
  ]);

  const ccl = await cclOverMep(today);
  const horizon = addDays(today, 365);
  const rows: FixedRow[] = holdings.map((h) => {
    const data = bonds.get(h.instrumentId);
    const an = data
      ? analyzeBond(
          data.flows,
          h.price ? Number(h.price) : null,
          today,
          fxAdjFor(data.meta, h.currency, ccl),
          typeof data.meta.issueDate === "string" ? data.meta.issueDate : null,
        )
      : null;
    const value = h.baseValue!;
    // Payments are in the bond's currency; scale them to the display one.
    const factor =
      h.marketValue && !h.marketValue.isZero()
        ? value.div(h.marketValue)
        : new Decimal(1);
    const interest = h.payments
      .filter((p) => p.date <= horizon)
      .reduce((s, p) => s.plus(p.interest), new Decimal(0))
      .mul(factor);
    const str = (k: string) =>
      typeof data?.meta[k] === "string" ? (data.meta[k] as string) : null;
    return {
      symbol: h.symbol,
      name: h.name,
      type: h.type,
      accountName: h.accountName,
      value: value.toNumber(),
      ytm: an?.yieldToMaturity ?? null,
      duration: an?.modifiedDuration ?? null,
      maturity: an?.maturity ?? null,
      nextPayment: an?.nextPayment ?? null,
      interest12m: interest.toNumber(),
      issuerType: str("issuerType"),
      law: str("law"),
    };
  });
  const unknown = te("noSheet");
  const s = summarizeFixedIncome(rows, unknown);

  const money = (v: number) =>
    formatMoney(new Decimal(v).toFixed(), cur, locale);
  const num = (v: number, d = 1) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: d }).format(v);
  const pct = (v: number) => `${num(v)} %`;
  const day = (d: string | null) =>
    d
      ? new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })
          .format(new Date(`${d}T00:00:00Z`))
          .replace(".", "")
      : "—";

  if (!s.items.length)
    return <p className="text-muted-foreground">{te("emptyFixed")}</p>;

  const split = (title: string, data: Bucket[]) => (
    <div key={title} className="flex flex-col gap-2 rounded-lg border p-3">
      <h3 className="text-sm font-medium">{title}</h3>
      {data.map((b) => (
        <div key={b.key} className="flex flex-col gap-1">
          <div className="flex justify-between text-sm">
            <span className={b.key === unknown ? "text-muted-foreground" : ""}>
              {b.key}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {pct(b.share)}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-muted">
            <div
              className="h-1.5 rounded-full bg-primary"
              style={{ width: `${Math.max(b.share, 0.5)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );

  const tiles: [string, string, string?][] = [
    [te("fixedTotal"), money(s.total)],
    [te("ytm"), s.ytm !== null ? pct(s.ytm * 100) : "—", te("ytmHelp")],
    [
      te("duration"),
      s.duration !== null ? te("years", { n: num(s.duration, 2) }) : "—",
    ],
    [
      te("interest12m"),
      money(s.interest12m),
      s.total
        ? te("onValue", { pct: pct((s.interest12m / s.total) * 100) })
        : "",
    ],
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="rounded-lg border p-3">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-xl font-semibold tabular-nums">{value}</div>
            {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left [&>th]:px-2 [&>th]:py-1">
              <th>{t("symbol")}</th>
              <th className="text-right">{t("value")}</th>
              <th className="text-right">%</th>
              <th className="text-right">{te("ytm")}</th>
              <th className="text-right">{te("duration")}</th>
              <th className="text-right">{te("maturity")}</th>
              <th className="text-right">{te("next")}</th>
            </tr>
          </thead>
          <tbody>
            {s.items.map((i) => (
              <tr
                key={i.symbol}
                className="odd:bg-muted/40 [&>td]:px-2 [&>td]:py-1.5"
              >
                <td>
                  <Link
                    href={`/investments/asset?s=${encodeURIComponent(i.symbol)}`}
                    className="font-medium hover:underline"
                  >
                    {i.symbol}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {t(`type.${i.type}`)} · {i.accounts.join(", ")}
                  </span>
                </td>
                <td className="text-right tabular-nums">{money(i.value)}</td>
                <td className="text-right tabular-nums">{pct(i.share)}</td>
                <td className="text-right tabular-nums">
                  {i.ytm !== null ? pct(i.ytm * 100) : "—"}
                </td>
                <td className="text-right tabular-nums">
                  {i.duration !== null ? num(i.duration, 2) : "—"}
                </td>
                <td className="text-right tabular-nums">{day(i.maturity)}</td>
                <td className="text-right tabular-nums">
                  {day(i.nextPayment)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {split(te("byMaturity"), s.byMaturityYear)}
        {split(te("byIssuer"), s.byIssuerType)}
        {split(te("byLaw"), s.byLaw)}
      </div>
      <p className="text-xs text-muted-foreground">{te("fixedNote")}</p>
    </>
  );
}
