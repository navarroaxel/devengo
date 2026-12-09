import { useTranslations } from "next-intl";
import type { AssetFormatters } from "@/lib/asset-format";
import type { ReceivedPayment } from "@/server/services/asset-detail";

/** Coupons, amortizations and dividends already collected. */
export function ReceivedSection({
  received,
  fmt,
}: {
  received: ReceivedPayment[];
  fmt: AssetFormatters;
}) {
  const ta = useTranslations("Asset");
  const { money, day } = fmt;
  if (received.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-medium">{ta("received")}</h2>
      <table className="w-full text-sm">
        <tbody>
          {received.map((r, i) => (
            <tr key={i} className="odd:bg-muted/40 [&>td]:px-2 [&>td]:py-1.5">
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
  );
}
