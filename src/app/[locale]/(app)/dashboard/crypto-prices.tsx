import Decimal from "decimal.js";
import { Coins } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { formatPercent } from "@/lib/money";
import { CRYPTO_ASSETS, type WidgetPrefs } from "@/lib/schemas/widgets";
import { usdtTickers } from "@/server/providers/binance";
import { coinGeckoLive } from "@/server/providers/coingecko";
import { WidgetEditor } from "./widget-editor";

interface Quote {
  /** USDT per token. */
  price: string;
  /** Rolling 24h change in percent. */
  changePct: string | null;
  /** CoinGecko only quotes USD, so those rows say so instead of passing as USDT. */
  inUsd?: boolean;
}

/** Price and 24h move of each chosen token against USDT. A source that is down only drops its own tokens. */
export async function CryptoPrices({
  locale,
  prefs,
}: {
  locale: string;
  prefs: WidgetPrefs;
}) {
  const codes = prefs.crypto;
  const t = await getTranslations("Dashboard");
  // Order follows the user's choice; unknown codes were filtered by the schema.
  const chosen = codes.flatMap(
    (c) => CRYPTO_ASSETS.find((a) => a.code === c) ?? [],
  );
  const binanceIds = chosen
    .filter((a) => a.source === "binance")
    .map((a) => a.id);
  const geckoIds = chosen
    .filter((a) => a.source === "coingecko")
    .map((a) => a.id);

  const [binance, gecko] = await Promise.all([
    binanceIds.length > 0 ? usdtTickers(binanceIds).catch(() => []) : [],
    geckoIds.length > 0 ? coinGeckoLive(geckoIds).catch(() => []) : [],
  ]);
  const quotes = new Map<string, Quote>();
  for (const b of binance)
    quotes.set(`binance:${b.asset}`, {
      price: b.price,
      changePct: b.changePct,
    });
  for (const g of gecko)
    quotes.set(`coingecko:${g.id}`, {
      price: g.price,
      changePct: g.changePct,
      inUsd: true,
    });

  const rows = chosen.flatMap((a) => {
    const q = quotes.get(`${a.source}:${a.id}`);
    return q ? [{ asset: a, quote: q }] : [];
  });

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
          className="inline-flex size-6 items-center justify-center rounded-full bg-indigo-500 text-white"
          aria-hidden
        >
          <Coins className="size-3.5" />
        </span>
        {t("cryptoTitle")}
        <span className="text-sm font-normal text-muted-foreground">
          {t("cryptoVs")}
        </span>
        <WidgetEditor kind="crypto" prefs={prefs} />
      </h2>
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("widgetEmpty")}</p>
      )}
      <ul className="flex flex-col gap-3 text-sm">
        {rows.map(({ asset: a, quote: q }) => {
          const day = q.changePct ? new Decimal(q.changePct).div(100) : null;
          return (
            <li
              key={a.code}
              className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4"
            >
              <span className="flex items-center gap-2.5">
                <Image
                  src={a.logo}
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 shrink-0 rounded-full"
                />
                <span className="flex flex-col leading-tight">
                  <span className="font-medium">{a.code}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.name}
                  </span>
                </span>
              </span>
              <span
                className={`tabular-nums ${
                  !day || day.isZero()
                    ? "text-muted-foreground"
                    : day.isNegative()
                      ? "text-destructive"
                      : "text-emerald-600"
                }`}
              >
                {day ? formatPercent(day, locale) : ""}
              </span>
              <span className="min-w-24 text-right font-semibold tabular-nums">
                {price(new Decimal(q.price))}
                {q.inUsd && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    USD
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
