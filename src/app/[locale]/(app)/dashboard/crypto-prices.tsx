import Decimal from "decimal.js";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { formatPercent } from "@/lib/money";
import { usdtTickers } from "@/server/providers/binance";

// The coins' own marks (from their CoinMarketCap pages), like the Tether coin.
const ASSETS = [
  { code: "BTC", name: "Bitcoin", logo: "/crypto/btc.png", round: true },
  { code: "NEXO", name: "Nexo", logo: "/crypto/nexo.png", round: false },
] as const;

/** A generic crypto coin (hexagon, the blockchain glyph), so the card mark is not one of its two assets. Decorative. */
function CryptoLogo() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#6366F1" />
      <polygon
        points="16,6.5 24.2,11.25 24.2,20.75 16,25.5 7.8,20.75 7.8,11.25"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="16,12 19.5,14 19.5,18 16,20 12.5,18 12.5,14"
        fill="#fff"
      />
    </svg>
  );
}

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
        <CryptoLogo />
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
                <Image
                  src={a.logo}
                  alt=""
                  width={28}
                  height={28}
                  className={`size-7 shrink-0 ${a.round ? "rounded-full" : "rounded-lg"}`}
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
