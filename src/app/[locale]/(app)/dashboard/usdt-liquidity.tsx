import Decimal from "decimal.js";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { bestBid } from "@/lib/usdt-liquidity";
import { usdtArsBids } from "@/server/providers/criptoya";
import { getHoldings } from "@/server/services/investments";

const NAMES: Record<string, string> = {
  fiwind: "Fiwind",
  belo: "Belo",
  satoshitango: "SatoshiTango",
};

/** Exchange marks (their public favicons), shown only to tell the rows apart. */
function ExchangeLogo({ id }: { id: string }) {
  if (!(id in NAMES)) return null;
  return (
    <Image
      src={`/exchanges/${id}.png`}
      alt=""
      width={20}
      height={20}
      className="size-5 rounded-full object-cover"
    />
  );
}

/** Tether's green coin: a T over an ellipse. Decorative, so hidden from screen readers. */
function TetherLogo() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#26A17B" />
      <rect x="8.5" y="7.5" width="15" height="3.6" fill="#fff" />
      <rect x="14.1" y="10.5" width="3.8" height="14.5" fill="#fff" />
      <ellipse
        cx="16"
        cy="15.4"
        rx="9.3"
        ry="2.6"
        fill="none"
        stroke="#fff"
        strokeWidth="1.5"
      />
    </svg>
  );
}

/**
 * What the user's USDT would fetch in ARS today: the best buy price among the
 * exchanges they sell on. Quietly renders nothing if the quote source is down.
 */
export async function UsdtLiquidity({
  userId,
  today,
  locale,
}: {
  userId: string;
  today: string;
  locale: string;
}) {
  const t = await getTranslations("Dashboard");
  let bids;
  try {
    bids = await usdtArsBids();
  } catch {
    return null;
  }
  const best = bestBid(bids);
  if (!best) return null;

  const { groups } = await getHoldings(userId, today, "USD_MEP", {
    types: ["stablecoin"],
  });
  const usdt = groups
    .flatMap((g) => g.types.flatMap((ty) => ty.rows))
    .filter((r) => r.symbol === "USDT")
    .reduce((s, r) => s.plus(r.position.quantity), new Decimal(0));

  // In the list the currency is implied (pesos), so print plain numbers.
  const num = (v: Decimal.Value) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      // Spanish skips the separator on 4-digit numbers (1741,08); keep it always.
      useGrouping: "always",
    }).format(new Decimal(v).toNumber());
  const ars = (v: Decimal.Value) => `${num(v)} ARS`;

  return (
    <section className="min-w-80 flex-1 rounded-xl border bg-card p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <TetherLogo />
        {t("usdtTitle")}
      </h2>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline text-2xl font-bold tabular-nums">
          {num(best.netBid)}
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            / {num(best.netAsk)}
          </span>
          <span className="ml-3 inline-flex items-center gap-1.5 self-center text-sm font-normal text-muted-foreground">
            <ExchangeLogo id={best.id} />
            {NAMES[best.id] ?? best.id}
          </span>
        </div>
        {usdt.gt(0) && (
          <div className="text-sm text-muted-foreground">
            {t("usdtHolding", {
              amount: new Intl.NumberFormat(locale, {
                maximumFractionDigits: 2,
              }).format(usdt.toNumber()),
            })}{" "}
            ≈{" "}
            <strong className="text-foreground">
              {ars(usdt.mul(best.netBid))}
            </strong>
          </div>
        )}
      </div>
      {bids.length > 1 && (
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          {/* The best bid is already the headline above, so list only the others. */}
          {bids
            .filter((b) => b.id !== best.id)
            .sort((a, b) => b.netBid - a.netBid)
            .map((b) => (
              <li key={b.id} className="flex justify-between gap-3">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <ExchangeLogo id={b.id} />
                  {NAMES[b.id] ?? b.id}
                </span>
                <span className="tabular-nums">
                  {num(b.netBid)}
                  <span className="ml-1 text-xs text-muted-foreground">
                    / {num(b.netAsk)}
                  </span>
                </span>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
