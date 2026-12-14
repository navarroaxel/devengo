"use client";

import Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  outstandingByCurrency,
  type LoanDirection,
  type LoanView,
} from "@/lib/loans";
import { formatMoney } from "@/lib/money";
import {
  addLoanPayment,
  deleteLoan,
  deleteLoanPayment,
  saveLoan,
} from "@/server/actions/loans";

const DIRECTIONS: LoanDirection[] = ["borrowed", "lent"];

export function LoansSection({
  loans,
  locale,
  today,
}: {
  loans: LoanView[];
  locale: string;
  today: string;
}) {
  const t = useTranslations("Loans");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const [pending, start] = useTransition();
  const money = (v: string, c: string) => formatMoney(v, c, locale);
  // Wording differs by direction: a lent loan is collected, not paid.
  const keyFor = (key: string, d: LoanDirection) =>
    d === "lent" ? `${key}Lent` : key;
  const label = (key: string, d: LoanDirection) => t(keyFor(key, d));
  // Settled loans stay in the data (they shape the net worth history) but
  // are tucked away so the lists only show what is still open.
  const isSettled = (l: LoanView) => new Decimal(l.outstanding).isZero();
  const settled = loans.filter(isSettled);

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    done?: () => void,
  ) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast(t("saved"));
        done?.();
      } else
        toast.error(
          t(r.error === "exceedsBalance" ? "exceedsBalance" : "error"),
        );
    });

  const onAdd = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(
      () =>
        saveLoan(null, {
          counterparty: f.get("counterparty"),
          direction: f.get("direction"),
          currency: f.get("currency"),
          principal: f.get("principal"),
          date: f.get("date"),
          notes: f.get("notes") ?? "",
        }),
      () => setAdding(false),
    );
  };

  const onPay = (e: React.FormEvent<HTMLFormElement>, loanId: string) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(() =>
      addLoanPayment({
        loanId,
        date: f.get("date"),
        amount: f.get("amount"),
        notes: f.get("notes") ?? "",
      }),
    );
    e.currentTarget.reset();
  };

  const renderLoan = (l: LoanView) => {
    const done = isSettled(l);
    const pct = new Decimal(l.paid)
      .div(l.principal)
      .times(100)
      .toDecimalPlaces(0)
      .clamp(0, 100)
      .toNumber();
    const progressText = t(keyFor("progress", l.direction), {
      paid: money(l.paid, l.currency),
      total: money(l.principal, l.currency),
    });
    return (
      <li key={l.id} className={done ? "opacity-60" : undefined}>
        <button
          type="button"
          className="flex w-full items-baseline justify-between gap-3 text-left text-sm"
          onClick={() => setOpen(open === l.id ? null : l.id)}
          aria-expanded={open === l.id}
        >
          <span>
            {l.counterparty}
            {l.notes && (
              <span className="ml-2 text-muted-foreground">{l.notes}</span>
            )}
          </span>
          <span className="tabular-nums">
            {done
              ? label("settled", l.direction)
              : money(l.outstanding, l.currency)}
          </span>
        </button>
        <div
          className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={progressText}
        >
          <div
            className="h-full rounded-full bg-emerald-600"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{progressText}</p>

        {open === l.id && (
          <div className="mt-2 flex flex-col gap-2 rounded-lg border p-3 text-sm">
            <form
              onSubmit={(e) => onPay(e, l.id)}
              className="grid gap-2 @xl:grid-cols-[1fr_1fr_1fr_auto]"
            >
              <Input name="date" type="date" defaultValue={today} required />
              <Input
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder={label("paymentAmount", l.direction)}
                required
              />
              <Input name="notes" placeholder={t("notes")} />
              <Button type="submit" disabled={pending}>
                {label("pay", l.direction)}
              </Button>
            </form>
            {l.payments.length > 0 && (
              <ul className="flex flex-col gap-1 text-muted-foreground">
                {l.payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      {p.date}
                      {p.notes && ` · ${p.notes}`}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">
                        {money(p.amount, l.currency)}
                      </span>
                      <button
                        type="button"
                        aria-label={label("delete", l.direction)}
                        className="hover:text-foreground"
                        disabled={pending}
                        onClick={() => run(() => deleteLoanPayment(p.id))}
                      >
                        ×
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="self-start text-xs text-muted-foreground underline"
              disabled={pending}
              onClick={() => {
                if (window.confirm(label("deleteConfirm", l.direction)))
                  run(
                    () => deleteLoan(l.id),
                    () => setOpen(null),
                  );
              }}
            >
              {label("deleteLoan", l.direction)}
            </button>
          </div>
        )}
      </li>
    );
  };

  const renderGroup = (direction: LoanDirection) => {
    const all = loans.filter((l) => l.direction === direction);
    const active = all.filter((l) => !isSettled(l));
    const totals = Object.entries(outstandingByCurrency(active))
      .map(([c, v]) => money(v, c))
      .join(" · ");
    return (
      <div key={direction}>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-medium text-muted-foreground">
            {t(direction)}
          </h3>
          {totals && <span className="text-sm tabular-nums">{totals}</span>}
        </div>
        {active.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {label("noOutstanding", direction)}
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
    <section className="@container rounded-xl border bg-card p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("title")}</h2>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setAdding((v) => !v)}
        >
          {adding ? t("cancel") : t("add")}
        </Button>
      </div>

      {adding && (
        <form
          onSubmit={onAdd}
          className="mb-4 grid gap-2 rounded-lg border p-3 @md:grid-cols-2"
        >
          <select
            name="direction"
            defaultValue="borrowed"
            className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
            aria-label={t("direction")}
          >
            {DIRECTIONS.map((d) => (
              <option key={d} value={d}>
                {t(d)}
              </option>
            ))}
          </select>
          <Input name="counterparty" placeholder={t("counterparty")} required />
          <Input
            name="principal"
            inputMode="decimal"
            autoComplete="off"
            placeholder={t("principal")}
            required
          />
          <select
            name="currency"
            defaultValue="USD"
            className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
            aria-label={t("currency")}
          >
            <option value="USD">USD</option>
            <option value="ARS">ARS</option>
          </select>
          <Input name="date" type="date" defaultValue={today} required />
          <Input name="notes" placeholder={t("notes")} />
          <Button type="submit" disabled={pending} className="@md:col-span-2">
            {t("save")}
          </Button>
        </form>
      )}

      {loans.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {DIRECTIONS.map(renderGroup)}
          {settled.length > 0 && (
            <button
              type="button"
              className="self-start text-xs text-muted-foreground underline"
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
    </section>
  );
}
