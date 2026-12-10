import Decimal from "decimal.js";
import { Bitcoin, Coins } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { formatPercent } from "@/lib/money";
import { usdtTickers } from "@/server/providers/binance";

const ASSETS = [
  {
    code: "BTC",
    name: "Bitcoin",
    Icon: Bitcoin,
    tint: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  },
  {
    code: "NEXO",
    name: "Nexo",
    Icon: Coins,
    tint: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  },
] as const;

/** BTC and NEXO priced in USDT, with the rolling 24h move. Renders nothing if the quote source is down. */
export async function CryptoPrices({ locale }: { locale: string }) {
  const t = await getTranslations("Dashboard");
  let tickers;
  try {
    tickers = await usdtTickers(ASSETS.map((a) => a.code));
  } catch {
    return null;
  }
  if (tickers.length === 0) return null;

  // Coins worth a few cents need more decimals than ones worth thousands.
  const price = (v: Decimal) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: v.gte(100) ? 2 : 4,
      maximumFractionDigits: v.gte(100) ? 2 : 4,
      useGrouping: "always",
    }).format(v.toNumber());

  return (
    <section className="min-w-72 flex-1 rounded-xl border bg-card p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <span
          className="inline-flex size-6 items-center justify-center rounded-full bg-orange-500 text-white"
          aria-hidden
        >
          <Bitcoin className="size-4" />
        </span>
        {t("cryptoTitle")}
        <span className="text-sm font-normal text-muted-foreground">
          {t("cryptoVs")}
        </span>
      </h2>
      <ul className="flex flex-col gap-3 text-sm">
        {ASSETS.map((a) => {
          const tk = tickers.find((x) => x.asset === a.code);
          if (!tk) return null;
          const day = new Decimal(tk.changePct).div(100);
          return (
            <li
              key={a.code}
              className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4"
            >
              <span className="flex items-center gap-2.5">
                <span
                  className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg ${a.tint}`}
                  aria-hidden
                >
                  <a.Icon className="size-4" />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="font-medium">{a.code}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.name}
                  </span>
                </span>
              </span>
              <span
                className={`tabular-nums ${
                  day.isZero()
                    ? "text-muted-foreground"
                    : day.isNegative()
                      ? "text-destructive"
                      : "text-emerald-600"
                }`}
              >
                {formatPercent(day, locale)}
              </span>
              <span className="min-w-24 text-right font-semibold tabular-nums">
                {price(new Decimal(tk.price))}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
