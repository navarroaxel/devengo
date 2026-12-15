"use client";

import Decimal from "decimal.js";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  loanKey,
  outstandingByCurrency,
  type LoanDirection,
  type LoanView,
} from "@/lib/loans";
import { formatMoney } from "@/lib/money";
import { LoanAddDialog } from "./loan-add-dialog";
import { LoanDetailDialog } from "./loan-detail-dialog";
import { DIRECTIONS, DIRECTION_STYLE } from "./loan-direction";

// Settled loans stay in the data (they shape the net worth history) but are
// tucked away so the lists only show what is still open.
const isSettled = (l: LoanView) => new Decimal(l.outstanding).isZero();

export function LoansSection({
  loans,
  locale,
  today,
  className = "",
}: {
  loans: LoanView[];
  locale: string;
  today: string;
  /** Layout of the card in its row, decided by the page. */
  className?: string;
}) {
  const t = useTranslations("Loans");
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const money = (v: string, c: string) => formatMoney(v, c, locale);
  const settled = loans.filter(isSettled);
  // Looked up by id so the dialog follows the fresh data after each save, and
  // closes by itself when its loan is deleted.
  const openLoan = loans.find((l) => l.id === openId) ?? null;

  const renderLoan = (l: LoanView) => {
    const pct = new Decimal(l.paid)
      .div(l.principal)
      .times(100)
      .toDecimalPlaces(0)
      .clamp(0, 100)
      .toNumber();
    const progress = t(loanKey("progress", l.direction), {
      paid: money(l.paid, l.currency),
      total: money(l.principal, l.currency),
    });
    const done = isSettled(l);
    return (
      <li key={l.id} className={done ? "opacity-60" : undefined}>
        {/* The whole row is the target: hover, chevron and focus ring show it opens. */}
        <button
          type="button"
          className="group -mx-2 flex w-[calc(100%+1rem)] cursor-pointer flex-col gap-1 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          onClick={() => setOpenId(l.id)}
          aria-haspopup="dialog"
        >
          <span className="flex w-full items-baseline justify-between gap-3">
            <span>
              {l.counterparty}
              {l.notes && (
                <span className="ml-2 text-muted-foreground">{l.notes}</span>
              )}
            </span>
            <span className="flex items-center gap-1 tabular-nums">
              {done
                ? t(loanKey("settled", l.direction))
                : money(l.outstanding, l.currency)}
              <ChevronRight
                aria-hidden
                className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
              />
            </span>
          </span>
          <span
            className="block h-1.5 w-full overflow-hidden rounded-full bg-muted"
            aria-hidden
          >
            <span
              className="block h-full rounded-full bg-emerald-600"
              style={{ width: `${pct}%` }}
            />
          </span>
          <span className="text-xs text-muted-foreground">{progress}</span>
        </button>
      </li>
    );
  };

  const renderGroup = (direction: LoanDirection) => {
    const { Icon, icon } = DIRECTION_STYLE[direction];
    const all = loans.filter((l) => l.direction === direction);
    const active = all.filter((l) => !isSettled(l));
    const totals = Object.entries(outstandingByCurrency(active))
      .map(([c, v]) => money(v, c))
      .join(" · ");
    return (
      <div key={direction}>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <Icon className={`size-4 ${icon}`} aria-hidden />
            {t(direction)}
          </h3>
          {totals && <span className="text-sm tabular-nums">{totals}</span>}
        </div>
        {active.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t(loanKey("noOutstanding", direction))}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">{active.map(renderLoan)}</ul>
        )}
        {showSettled && all.some(isSettled) && (
          <ul className="mt-3 flex flex-col gap-3">
            {all.filter(isSettled).map(renderLoan)}
          </ul>
        )}
      </div>
    );
  };

  return (
    <section
      className={`@container min-w-0 rounded-xl border bg-card p-5 ${className}`}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("title")}</h2>
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          {t("add")}
        </Button>
      </div>

      {loans.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        // I owe on the left, owed to me on the right once the card is wide
        // enough for two columns; stacked otherwise.
        <div className="grid gap-5 @2xl:grid-cols-2">
          {DIRECTIONS.map(renderGroup)}
          {settled.length > 0 && (
            <button
              type="button"
              className="justify-self-start text-xs text-muted-foreground underline @2xl:col-span-2"
              aria-expanded={showSettled}
              onClick={() => setShowSettled((v) => !v)}
            >
              {showSettled
                ? t("hideSettled")
                : t("showSettled", { count: settled.length })}
            </button>
          )}
        </div>
      )}

      <LoanAddDialog
        open={adding}
        onClose={() => setAdding(false)}
        today={today}
      />
      <LoanDetailDialog
        loan={openLoan}
        locale={locale}
        today={today}
        onClose={() => setOpenId(null)}
      />
    </section>
  );
}
