import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvestmentsNav } from "@/components/investments-nav";
import { Link } from "@/i18n/navigation";
import { displayCurrency } from "@/lib/display-currency";
import { businessToday } from "@/lib/dates";
import { netWorthAt } from "@/lib/networth";
import { requireSession } from "@/server/auth";
import { getVariableIncomeTarget } from "@/server/services/portfolio-goal";
import { loadNwData } from "@/server/services/networth";
import { Suspense } from "react";
import { Analysis } from "./analysis";
import { Distribution } from "./distribution";

export default async function DistributionPage({
  params,
  searchParams,
}: PageProps<"/[locale]/investments/distribution">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Investments");
  const ti = await getTranslations("Investments");
  const td = await getTranslations("Dashboard");
  const today = businessToday();
  const sp = await searchParams;

  const u = session.user as { baseCurrency?: string };
  // ?cur= overrides the saved display currency for this view only.
  const cur = displayCurrency(sp.cur, u.baseCurrency ?? "ARS");

  const target = await getVariableIncomeTarget(session.user.id);
  const nw = await netWorthAt(await loadNwData(session.user.id, today), today);
  const typeLabel = (k: string) =>
    k === "cash" || k === "debt" ? td(k) : ti(`type.${k}`);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <InvestmentsNav active="distribution" />
      <div className="flex gap-1">
        {(["ars", "usd"] as const).map((c) => (
          <Link
            key={c}
            href={`/investments/distribution?cur=${c}`}
            className={`rounded-md px-3 py-1.5 text-sm ${cur.toLowerCase() === c ? "bg-accent font-medium" : "text-muted-foreground"}`}
          >
            {c.toUpperCase()}
          </Link>
        ))}
      </div>
      <Distribution
        userId={session.user.id}
        today={today}
        cur={cur}
        locale={locale}
        nw={nw}
        typeLabel={typeLabel}
        target={target}
      />
      {/* 13 months of flows: let the rest of the page show first. */}
      <Suspense
        fallback={
          <div className="h-72 animate-pulse rounded-xl border bg-card" />
        }
      >
        <Analysis
          userId={session.user.id}
          today={today}
          cur={cur}
          locale={locale}
          nw={nw}
          typeLabel={typeLabel}
        />
      </Suspense>
    </div>
  );
}
