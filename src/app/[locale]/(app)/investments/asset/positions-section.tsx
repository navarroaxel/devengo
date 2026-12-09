import Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import { sharesOf, type summarizeAsset } from "@/lib/investments/asset-detail";
import type { AssetFormatters } from "@/lib/asset-format";
import type { Holding } from "@/server/services/investments";

type Summary = ReturnType<typeof summarizeAsset>;

/** Per-account positions: by underlying share for equities, by unit otherwise. */
export function PositionsSection({
  holdings,
  summary,
  fmt,
}: {
  holdings: Holding[];
  summary: Summary;
  fmt: AssetFormatters;
}) {
  const t = useTranslations("Investments");
  const ta = useTranslations("Asset");
  const { money, num, pct } = fmt;
  const { equity, totalShares, totalBase, costBase, gain } = summary;
  return (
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
  );
}
