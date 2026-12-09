import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import { summarizeAsset } from "@/lib/investments/asset-detail";
import { analyzeBond, remaining } from "@/lib/investments/bond-analytics";
import { assetFormatters } from "@/lib/asset-format";
import { AgendaSection } from "./agenda-section";
import { PositionsSection } from "./positions-section";
import { ReceivedSection } from "./received-section";
import { requireSession } from "@/server/auth";
import {
  cclOverMep,
  fxAdjFor,
  loadAsset,
} from "@/server/services/asset-detail";

export default async function AssetPage({
  params,
  searchParams,
}: PageProps<"/[locale]/investments/asset">) {
  const { locale } = await params;
  const sp = await searchParams;
  const symbol = (Array.isArray(sp.s) ? sp.s[0] : sp.s) ?? "";
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const key = symbol.trim();
  const t = await getTranslations("Investments");
  const ta = await getTranslations("Asset");
  const today = businessToday();
  const u = session.user as { baseCurrency?: string; stablecoinPeg?: boolean };

  const { holdings, received, bonds } = await loadAsset(
    session.user.id,
    today,
    u.baseCurrency === "USD_CCL" ? "USD_CCL" : "USD_MEP",
    key,
    u.stablecoinPeg,
  );
  if (!key || !holdings.length) notFound();

  const summary = summarizeAsset(holdings);
  const { cur, mixedCurrency, totalBase, gain, gainPct, equity, next } =
    summary;
  const fmt = assetFormatters(locale, cur);
  const { money, num, pct, day } = fmt;
  const first = holdings[0];

  // Fact sheet and yield figures for the first listing that has a schedule.
  const bondHolding = holdings.find(
    (h) => (bonds.get(h.instrumentId)?.flows.length ?? 0) > 0,
  );
  const bond = bondHolding ? bonds.get(bondHolding.instrumentId)! : null;
  const ccl = await cclOverMep(today);
  const an =
    bondHolding && bond
      ? analyzeBond(
          bond.flows,
          bondHolding.price ? Number(bondHolding.price) : null,
          today,
          fxAdjFor(bond.meta, bondHolding.currency, ccl),
          typeof bond.meta.issueDate === "string" ? bond.meta.issueDate : null,
        )
      : null;
  const meta = (k: string) =>
    typeof bond?.meta[k] === "string" ? (bond.meta[k] as string) : null;
  const left = an ? remaining(today, an.maturity) : null;
  const fact: [string, string | null][] = an
    ? [
        [ta("issueDate"), meta("issueDate") ? day(meta("issueDate")!) : null],
        [
          ta("maturity"),
          `${day(an.maturity)} · ${ta("remaining", { months: left!.months, days: left!.days })}`,
        ],
        [ta("issuer"), meta("issuer")],
        [ta("issuerType"), meta("issuerType")],
        [ta("country"), meta("country")],
        [ta("law"), meta("law")],
        [ta("paymentCurrency"), meta("paymentCurrency")],
      ]
    : [];
  const tech: [string, string | null][] = an
    ? [
        [
          ta("annualRate"),
          meta("coupon") ?? bond?.meta.coupon?.toString() ?? null,
        ],
        [ta("residual"), `${num(an.residual)} %`],
        [ta("accrued"), num(an.accrued, 4)],
        [ta("technicalValue"), num(an.technicalValue, 4)],
        [ta("parity"), an.parity ? `${num(an.parity)} %` : null],
        [
          ta("ytm"),
          an.yieldToMaturity !== null
            ? `${num(an.yieldToMaturity * 100)} %`
            : null,
        ],
        [
          ta("duration"),
          an.modifiedDuration !== null ? num(an.modifiedDuration) : null,
        ],
      ]
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/investments"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {t("nav.holdings")}
        </Link>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">
          {key.toUpperCase()}{" "}
          <span className="text-lg font-normal text-muted-foreground">
            {first.name.replace(/\s*\(CEDEAR\)\s*$/i, "")}
          </span>
        </h1>
        <p className="text-sm text-muted-foreground">
          {[...new Set(holdings.map((h) => h.symbol))]
            .map((sym) => {
              const h = holdings.find((x) => x.symbol === sym)!;
              const label = `${ta(`typeOne.${h.type}`)} ${sym}`;
              return h.cedearRatio
                ? `${label} (${ta("ratio", { ratio: num(h.cedearRatio) })})`
                : label;
            })
            .join(" · ")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={ta("value")} value={money(totalBase, "USD")} />
        <Tile
          label={ta("result")}
          value={gainPct ? pct(gainPct.toNumber()) : "—"}
          sub={money(gain, "USD")}
          tone={gain.gte(0) ? "up" : "down"}
        />
        <Tile
          label={ta("positions")}
          value={String(holdings.length)}
          sub={[...new Set(holdings.map((h) => h.accountName))].join(", ")}
        />
        <Tile
          label={ta("nextPayment")}
          value={next ? money(next.total, next.c) : "—"}
          sub={next ? `${day(next.date)} · ${next.sym}` : ta("noSchedule")}
        />
      </div>
      {!equity && (mixedCurrency || cur !== "USD") ? (
        <p className="-mt-3 text-xs text-muted-foreground">{ta("baseNote")}</p>
      ) : null}

      {an && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{ta("bondData")}</h2>
          <div className="grid gap-6 rounded-lg border p-4 md:grid-cols-2">
            {[
              [ta("issuance"), fact],
              [ta("technical"), tech],
            ].map(([title, rows]) => (
              <dl
                key={title as string}
                className="flex flex-col gap-1.5 text-sm"
              >
                <dt className="mb-1 font-medium">{title as string}</dt>
                {(rows as [string, string | null][])
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <span className="text-muted-foreground">{k}</span>
                      <span className="text-right font-medium tabular-nums">
                        {v}
                      </span>
                    </div>
                  ))}
              </dl>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {ta("bondNote", { currency: bondHolding!.currency })}
          </p>
        </section>
      )}

      <PositionsSection holdings={holdings} summary={summary} fmt={fmt} />

      <AgendaSection schedules={summary.schedules} fmt={fmt} />

      <ReceivedSection received={received} fmt={fmt} />
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "up" | "down";
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={`text-xl font-semibold tabular-nums ${tone === "up" ? "text-green-600" : tone === "down" ? "text-red-600" : ""}`}
      >
        {value}
      </div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
