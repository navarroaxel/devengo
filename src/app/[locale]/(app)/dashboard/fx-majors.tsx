import Decimal from "decimal.js";
import { getTranslations } from "next-intl/server";
import { FX_MAJORS } from "@/lib/fx-majors";
import { formatPercent } from "@/lib/money";
import type { WidgetPrefs } from "@/lib/schemas/widgets";
import { yahooLiveQuotes } from "@/server/providers/yahoo";
import { WidgetEditor } from "./widget-editor";

/**
 * EUR, GBP, JPY and BRL against the dollar, with the day's move. Quiet when the
 * quote source is down: the card just does not show.
 */
export async function FxMajors({
  locale,
  prefs,
}: {
  locale: string;
  prefs: WidgetPrefs;
}) {
  const t = await getTranslations("Dashboard");
  // Catalog order keeps the card stable however the boxes were ticked.
  const chosen = FX_MAJORS.filter((m) => prefs.currencies.includes(m.currency));
  const quotes =
    chosen.length > 0
      ? await yahooLiveQuotes(chosen.map((m) => m.symbol)).catch(() => [])
      : [];
  const rows = chosen.flatMap((m) => {
    const q = quotes.find((x) => x.symbol === m.symbol);
    if (!q) return [];
    const change =
      q.previousClose && !new Decimal(q.previousClose).isZero()
        ? new Decimal(q.price).div(q.previousClose).minus(1)
        : null;
    return [{ ...m, price: q.price, change }];
  });
  // Nothing picked still shows the card, so the gear can bring currencies back.
  if (rows.length === 0 && chosen.length > 0) return null;

  return (
    <section className="min-w-80 flex-1 rounded-xl border bg-card p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <span
          className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
          aria-hidden
        >
          $
        </span>
        {t("fxMajorsTitle")}
        <span className="text-sm font-normal text-muted-foreground">
          vs USD
        </span>
        <WidgetEditor kind="currencies" prefs={prefs} />
      </h2>
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("widgetEmpty")}</p>
      )}
      <ul className="flex flex-col gap-3 text-sm">
        {rows.map((r) => (
          <li
            key={r.symbol}
            className="flex items-center justify-between gap-3"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold text-muted-foreground"
                aria-hidden
              >
                {r.sign}
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="font-medium">{r.currency}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {t(`fxMajors.${r.currency}`)}
                </span>
              </span>
            </span>
            <span className="flex flex-col items-end leading-tight tabular-nums">
              <span className="font-semibold">
                {new Intl.NumberFormat(locale, {
                  minimumFractionDigits: r.decimals,
                  maximumFractionDigits: r.decimals,
                  useGrouping: "always",
                }).format(Number(r.price))}
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  {/* Euro and pound are quoted in dollars; the others as units per dollar. */}
                  {r.pair.startsWith("USD/") ? r.currency : "USD"}
                </span>
              </span>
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
