import Decimal from "decimal.js";
import {
  Landmark,
  ShieldAlert,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { formatPercent } from "@/lib/money";
import { STOCK_LOGOS } from "@/lib/stock-logos";
import { isSpecialMarket, type WidgetPrefs } from "@/lib/schemas/widgets";
import { countryRisk } from "@/server/providers/argentinadatos";
import { liveBonds } from "@/server/providers/data912";
import { yahooLiveQuotes } from "@/server/providers/yahoo";
import { WidgetEditor } from "./widget-editor";

interface Row {
  code: string;
  name: string | null;
  Icon: LucideIcon;
  tint: string;
  /** A fund's own mark, shown instead of the tinted icon. */
  logo?: string;
  price: string;
  /** Set when the price is not in USD, which the card heading assumes. */
  currency?: string;
  /** Day's move as a ratio (0.01 = +1 %), when known. */
  change: Decimal | null;
  /** Spread points instead of a price: formatted as "+13 pb", and a rise is bad news. */
  points?: { value: number; move: number | null };
}

// Tickers we have a mark and a translated name for; any other ticker gets a
// neutral icon and the name Yahoo reports.
const KNOWN: Record<string, { nameKey: string; logo: string }> = {
  SPY: { nameKey: "spy", logo: "/etf/spy.png" },
  VEA: { nameKey: "vea", logo: "/etf/vea.png" },
  EEM: { nameKey: "eem", logo: "/etf/eem.png" },
};

const GENERIC_TINT = "bg-muted text-muted-foreground";

/** Live prices of the user's chosen tickers, plus the AO29 bond and country risk if picked. Each part is dropped if its source is down. */
export async function MarketPrices({
  locale,
  prefs,
}: {
  locale: string;
  prefs: WidgetPrefs;
}) {
  const symbols = prefs.markets;
  const t = await getTranslations("Dashboard");
  const wantsTickers = symbols.filter((x) => !isSpecialMarket(x));
  // All sources start together so a slow one never delays the others. A symbol
  // that is a quoted bond (AO29, GD35) wins below; Yahoo just has no row for it.
  const [bonds, risk, quotes] = await Promise.all([
    wantsTickers.length > 0 ? liveBonds().catch(() => null) : null,
    symbols.includes("RIESGO") ? countryRisk().catch(() => null) : null,
    wantsTickers.length > 0
      ? yahooLiveQuotes(wantsTickers).catch(() => [])
      : [],
  ]);

  // Rows follow the order the user chose.
  const rows = symbols.flatMap((sym): Row[] => {
    const bond = bonds?.get(sym);
    if (bond) {
      return [
        {
          code: sym,
          name: t("market.bond"),
          Icon: Landmark,
          tint: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
          price: bond.price,
          change: bond.changePct ? new Decimal(bond.changePct).div(100) : null,
        },
      ];
    }
    if (sym === "RIESGO") {
      if (!risk) return [];
      return [
        {
          code: t("market.riskCode"),
          name: t("market.risk"),
          Icon: ShieldAlert,
          tint: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
          price: String(risk.points),
          change: null,
          points: {
            value: risk.points,
            move: risk.previous != null ? risk.points - risk.previous : null,
          },
        },
      ];
    }
    const q = quotes.find((x) => x.symbol === sym);
    if (!q) return [];
    const known = KNOWN[sym];
    return [
      {
        code: sym,
        name: known ? t(`market.${known.nameKey}`) : q.name,
        Icon: TrendingUp,
        tint: GENERIC_TINT,
        logo:
          known?.logo ??
          (STOCK_LOGOS.has(sym) ? `/stocks/${sym}.png` : undefined),
        price: q.price,
        currency: q.currency && q.currency !== "USD" ? q.currency : undefined,
        change:
          q.previousClose && !new Decimal(q.previousClose).isZero()
            ? new Decimal(q.price).div(q.previousClose).minus(1)
            : null,
      },
    ];
  });

  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: "always",
  });
  const integer = new Intl.NumberFormat(locale, { useGrouping: "always" });
  const signed = new Intl.NumberFormat(locale, { signDisplay: "exceptZero" });

  return (
    <section className="min-w-80 flex-1 rounded-xl border bg-card p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <span
          className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"
          aria-hidden
        >
          <TrendingUp className="size-3.5" />
        </span>
        {t("marketTitle")}
        <span className="text-sm font-normal text-muted-foreground">USD</span>
        <WidgetEditor kind="markets" prefs={prefs} />
      </h2>
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("widgetEmpty")}</p>
      )}
      <ul className="flex flex-col gap-3 text-sm">
        {rows.map((r) => (
          <li key={r.code} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2.5">
              {r.logo ? (
                <Image
                  src={r.logo}
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 shrink-0 rounded-lg ring-1 ring-border"
                />
              ) : (
                <span
                  className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg ${r.tint}`}
                  aria-hidden
                >
                  <r.Icon className="size-4" />
                </span>
              )}
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="font-medium">{r.code}</span>
                {r.name && (
                  <span className="truncate text-xs text-muted-foreground">
                    {r.name}
                  </span>
                )}
              </span>
            </span>
            <span className="flex flex-col items-end leading-tight tabular-nums">
              <span className="font-semibold">
                {r.points
                  ? `${integer.format(r.points.value)} ${t("market.bps")}`
                  : number.format(Number(r.price))}
                {r.currency && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    {r.currency}
                  </span>
                )}
              </span>
              {r.points && r.points.move !== null && (
                <span
                  className={`text-xs ${
                    r.points.move === 0
                      ? "text-muted-foreground"
                      : r.points.move > 0
                        ? "text-destructive"
                        : "text-emerald-600"
                  }`}
                >
                  {signed.format(r.points.move)} {t("market.bps")}
                </span>
              )}
              {r.change && (
                <span
                  className={`text-xs ${
                    r.change.isZero()
                      ? "text-muted-foreground"
                      : r.change.isNegative()
                        ? "text-destructive"
                        : "text-emerald-600"
                  }`}
                >
                  {formatPercent(r.change, locale)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
