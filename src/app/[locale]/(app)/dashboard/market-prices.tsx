import Decimal from "decimal.js";
import {
  Globe,
  Landmark,
  ShieldAlert,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { formatPercent } from "@/lib/money";
import { countryRisk } from "@/server/providers/argentinadatos";
import { liveBondQuote } from "@/server/providers/data912";
import { yahooLiveQuotes } from "@/server/providers/yahoo";

interface Row {
  code: string;
  nameKey: string;
  Icon: LucideIcon;
  tint: string;
  /** A fund's own mark, shown instead of the tinted icon. */
  logo?: string;
  price: string;
  /** Day's move as a ratio (0.01 = +1 %), when known. */
  change: Decimal | null;
  /** Spread points instead of a price: formatted as "+13 pb", and a rise is bad news. */
  points?: { value: number; move: number | null };
}

const ETFS = [
  {
    code: "SPY",
    nameKey: "spy",
    Icon: TrendingUp,
    tint: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
    logo: "/etf/spy.png",
  },
  {
    code: "VEA",
    nameKey: "vea",
    Icon: Globe,
    tint: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    logo: "/etf/vea.png",
  },
  {
    code: "EEM",
    nameKey: "eem",
    Icon: Globe,
    tint: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    logo: "/etf/eem.png",
  },
] as const;

/** Live prices of the reference ETFs and the AO29 bond, in USD. Each part is dropped if its source is down. */
export async function MarketPrices({ locale }: { locale: string }) {
  const t = await getTranslations("Dashboard");
  const [quotes, bond, risk] = await Promise.all([
    yahooLiveQuotes(ETFS.map((e) => e.code)).catch(() => []),
    liveBondQuote("AO29D").catch(() => null),
    countryRisk().catch(() => null),
  ]);

  const rows: Row[] = [];
  for (const e of ETFS) {
    const q = quotes.find((x) => x.symbol === e.code);
    if (!q) continue;
    const price = new Decimal(q.price);
    rows.push({
      ...e,
      price: q.price,
      change:
        q.previousClose && !new Decimal(q.previousClose).isZero()
          ? price.div(q.previousClose).minus(1)
          : null,
    });
  }
  if (bond)
    rows.push({
      code: "AO29",
      nameKey: "ao29",
      Icon: Landmark,
      tint: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
      price: bond.price,
      change: bond.changePct ? new Decimal(bond.changePct).div(100) : null,
    });
  if (risk)
    rows.push({
      code: t("market.riskCode"),
      nameKey: "risk",
      Icon: ShieldAlert,
      tint: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
      price: String(risk.points),
      change: null,
      points: {
        value: risk.points,
        move: risk.previous != null ? risk.points - risk.previous : null,
      },
    });
  if (rows.length === 0) return null;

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
      </h2>
      <ul className="flex flex-col gap-3 text-sm">
        {rows.map((r) => (
          <li key={r.code} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2.5">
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
              <span className="flex flex-col leading-tight">
                <span className="font-medium">{r.code}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`market.${r.nameKey}`)}
                </span>
              </span>
            </span>
            <span className="flex flex-col items-end leading-tight tabular-nums">
              <span className="font-semibold">
                {r.points
                  ? `${integer.format(r.points.value)} ${t("market.bps")}`
                  : number.format(Number(r.price))}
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
