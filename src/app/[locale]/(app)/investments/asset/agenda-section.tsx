import { useTranslations } from "next-intl";
import type { summarizeAsset } from "@/lib/investments/asset-detail";
import type { AssetFormatters } from "@/lib/asset-format";

/** Upcoming interest and amortization per listing, with the running total. */
export function AgendaSection({
  schedules,
  fmt,
}: {
  schedules: ReturnType<typeof summarizeAsset>["schedules"];
  fmt: AssetFormatters;
}) {
  const ta = useTranslations("Asset");
  const { money, day } = fmt;
  return (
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
  );
}
