import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvestmentsNav } from "@/components/investments-nav";
import { Link } from "@/i18n/navigation";
import { displayCurrency } from "@/lib/display-currency";
import { businessToday } from "@/lib/dates";
import { aggregateExposure } from "@/lib/investments/exposure";
import { groupBySector } from "@/lib/investments/sectors";
import { formatMoney } from "@/lib/money";
import { requireSession } from "@/server/auth";
import { getHoldings } from "@/server/services/investments";
import { FixedView } from "./fixed-view";

export default async function ExposurePage({
  params,
  searchParams,
}: PageProps<"/[locale]/investments/exposure">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Investments");
  const te = await getTranslations("Exposure");
  const today = businessToday();
  const sp = await searchParams;

  const u = session.user as { baseCurrency?: string; stablecoinPeg?: boolean };
  // ?cur= overrides the saved display currency for this view only.
  const cur = displayCurrency(sp.cur, u.baseCurrency ?? "ARS");

  const kindRaw = Array.isArray(sp.kind) ? sp.kind[0] : sp.kind;
  const kind = kindRaw === "fixed" ? "fixed" : "equity";
  const groupRaw = Array.isArray(sp.group) ? sp.group[0] : sp.group;
  const group = groupRaw === "sector" ? "sector" : "asset";

  // Holdings priced in the chosen currency: CEDEARs go through the user's
  // MEP/CCL rate, so they add up with USD-listed stocks of the same ticker.
  const baseCode =
    cur === "ARS"
      ? "ARS"
      : u.baseCurrency === "USD_CCL"
        ? "USD_CCL"
        : "USD_MEP";
  const result = await getHoldings(session.user.id, today, baseCode, {
    stablecoinPeg: u.stablecoinPeg,
  });
  const { total, items } = aggregateExposure(
    result.groups.flatMap((g) => g.types.flatMap((ty) => ty.rows)),
  );
  const sectors = group === "sector" ? groupBySector(items) : [];
  const money = (v: { toString(): string }) =>
    formatMoney(v.toString(), cur, locale);
  const pct = (v: { toNumber(): number }) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v.toNumber())} %`;

  const sh = (v: { toNumber(): number } | null) =>
    v
      ? te("shares", {
          n: new Intl.NumberFormat(locale, {
            maximumFractionDigits: 2,
          }).format(v.toNumber()),
        })
      : "";

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <InvestmentsNav active="exposure" />

      <div className="flex gap-1">
        {(["equity", "fixed"] as const).map((k) => (
          <Link
            key={k}
            href={`/investments/exposure?kind=${k}&cur=${cur.toLowerCase()}&group=${group}`}
            className={`rounded-md px-3 py-1.5 text-sm ${kind === k ? "bg-accent font-medium" : "text-muted-foreground"}`}
          >
            {te(`kind.${k}`)}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex gap-1">
          {(["ars", "usd"] as const).map((c) => (
            <Link
              key={c}
              href={`/investments/exposure?kind=${kind}&cur=${c}&group=${group}`}
              className={`rounded-md px-3 py-1.5 text-sm ${cur.toLowerCase() === c ? "bg-accent font-medium" : "text-muted-foreground"}`}
            >
              {c.toUpperCase()}
            </Link>
          ))}
        </div>
        {kind === "equity" && (
          <div className="flex gap-1">
            {(["asset", "sector"] as const).map((g) => (
              <Link
                key={g}
                href={`/investments/exposure?kind=equity&cur=${cur.toLowerCase()}&group=${g}`}
                className={`rounded-md px-3 py-1.5 text-sm ${group === g ? "bg-accent font-medium" : "text-muted-foreground"}`}
              >
                {te(`group.${g}`)}
              </Link>
            ))}
          </div>
        )}
        {kind === "equity" && (
          <p className="text-sm text-muted-foreground">
            {te("total")}: <b className="text-foreground">{money(total)}</b>
          </p>
        )}
      </div>

      {kind === "fixed" ? (
        <FixedView
          userId={session.user.id}
          today={today}
          cur={cur}
          baseCode={baseCode}
          locale={locale}
        />
      ) : items.length === 0 ? (
        <p className="text-muted-foreground">{te("empty")}</p>
      ) : group === "sector" ? (
        <ul className="flex flex-col gap-1">
          {sectors.map((g) => (
            <li key={g.sector} className="rounded-lg border p-3">
              <details>
                <summary className="flex cursor-pointer flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold">
                      {te(`sector.${g.sector}`)}
                    </span>
                    <span className="flex items-baseline gap-3 tabular-nums">
                      <span className="text-sm text-muted-foreground">
                        {money(g.value)}
                      </span>
                      <span className="w-16 text-right text-lg font-semibold">
                        {pct(g.share)}
                      </span>
                    </span>
                  </div>
                  <div
                    className="h-2 rounded-full bg-muted"
                    role="img"
                    aria-label={`${te(`sector.${g.sector}`)} ${pct(g.share)}`}
                  >
                    <div
                      className="h-2 rounded-full bg-primary"
                      style={{ width: `${Math.max(g.share.toNumber(), 0.5)}%` }}
                    />
                  </div>
                </summary>
                <table className="mt-3 w-full text-sm">
                  <tbody>
                    {g.members.map((m) => (
                      <tr key={m.key} className="odd:bg-muted/40">
                        <td className="px-2 py-1 font-medium">
                          <Link
                            href={`/investments/asset?s=${encodeURIComponent(m.key)}`}
                            className="hover:underline"
                          >
                            {m.key}
                          </Link>
                        </td>
                        <td className="px-2 py-1 text-muted-foreground">
                          {m.name}
                        </td>
                        <td className="px-2 py-1 text-right tabular-nums">
                          {money(m.value)}
                        </td>
                        <td className="w-16 px-2 py-1 text-right tabular-nums">
                          {pct(m.value.div(total).times(100))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((e) => (
            <li key={e.key} className="rounded-lg border p-3">
              <details>
                <summary className="flex cursor-pointer flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span>
                      <Link
                        href={`/investments/asset?s=${encodeURIComponent(e.key)}`}
                        className="font-semibold hover:underline"
                      >
                        {e.key}
                      </Link>{" "}
                      <span className="text-sm text-muted-foreground">
                        {e.name}
                      </span>
                    </span>
                    <span className="flex items-baseline gap-3 tabular-nums">
                      <span className="text-sm text-muted-foreground">
                        {sh(e.shares)}
                        {e.shares ? " · " : ""}
                        {money(e.value)}
                      </span>
                      <span className="w-16 text-right text-lg font-semibold">
                        {pct(e.share)}
                      </span>
                    </span>
                  </div>
                  <div
                    className="h-2 rounded-full bg-muted"
                    role="img"
                    aria-label={`${e.key} ${pct(e.share)}`}
                  >
                    <div
                      className="h-2 rounded-full bg-primary"
                      style={{ width: `${Math.max(e.share.toNumber(), 0.5)}%` }}
                    />
                  </div>
                </summary>
                <table className="mt-3 w-full text-sm">
                  <tbody>
                    {e.sources.map((s) => (
                      <tr
                        key={`${s.symbol}-${s.accountName}`}
                        className="odd:bg-muted/40"
                      >
                        <td className="px-2 py-1 font-medium">{s.symbol}</td>
                        <td className="px-2 py-1 text-muted-foreground">
                          {s.accountName} · {t(`type.${s.type}`)}
                        </td>
                        <td className="px-2 py-1 text-right text-muted-foreground tabular-nums">
                          {sh(s.shares)}
                        </td>
                        <td className="px-2 py-1 text-right tabular-nums">
                          {money(s.value)}
                        </td>
                        <td className="w-16 px-2 py-1 text-right tabular-nums">
                          {pct(s.value.div(total).times(100))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </li>
          ))}
        </ul>
      )}
      {kind === "equity" && (
        <p className="text-xs text-muted-foreground">
          {te("note")}
          {group === "sector" && ` ${te("sectorNote")}`}
        </p>
      )}
    </div>
  );
}
