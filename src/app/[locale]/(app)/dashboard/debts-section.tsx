"use client";

import Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DebtView } from "@/lib/debts";
import { formatMoney } from "@/lib/money";
import {
  addDebtPayment,
  deleteDebt,
  deleteDebtPayment,
  saveDebt,
} from "@/server/actions/debts";

export function DebtsSection({
  debts,
  locale,
  today,
}: {
  debts: DebtView[];
  locale: string;
  today: string;
}) {
  const t = useTranslations("Debts");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const [pending, start] = useTransition();
  const money = (v: string, c: string) => formatMoney(v, c, locale);
  // Settled debts stay in the data (they shape the net worth history) but
  // are tucked away so the list only shows what is still owed.
  const isSettled = (d: DebtView) => new Decimal(d.outstanding).isZero();
  const active = debts.filter((d) => !isSettled(d));
  const settled = debts.filter(isSettled);

  const run = (fn: () => Promise<{ ok: boolean }>, done?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast(t("saved"));
        done?.();
      } else toast.error(t("error"));
    });

  const onAdd = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(
      () =>
        saveDebt(null, {
          creditor: f.get("creditor"),
          currency: f.get("currency"),
          amount: f.get("amount"),
          date: f.get("date"),
          note: f.get("note") ?? "",
        }),
      () => setAdding(false),
    );
  };

  const onPay = (e: React.FormEvent<HTMLFormElement>, debtId: string) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(() =>
      addDebtPayment({
        debtId,
        date: f.get("date"),
        amount: f.get("amount"),
        note: f.get("note") ?? "",
      }),
    );
    e.currentTarget.reset();
  };

  const renderDebt = (d: DebtView) => {
    const done = isSettled(d);
    const pct = new Decimal(d.paid)
      .div(d.amount)
      .times(100)
      .toDecimalPlaces(0)
      .clamp(0, 100)
      .toNumber();
    return (
      <li key={d.id} className={done ? "opacity-60" : undefined}>
        <button
          type="button"
          className="flex w-full items-baseline justify-between gap-3 text-left text-sm"
          onClick={() => setOpen(open === d.id ? null : d.id)}
          aria-expanded={open === d.id}
        >
          <span>
            {d.creditor}
            {d.note && (
              <span className="ml-2 text-muted-foreground">{d.note}</span>
            )}
          </span>
          <span className="tabular-nums">
            {done ? t("settled") : money(d.outstanding, d.currency)}
          </span>
        </button>
        <div
          className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={t("progress", {
            paid: money(d.paid, d.currency),
            total: money(d.amount, d.currency),
          })}
        >
          <div
            className="h-full rounded-full bg-emerald-600"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("progress", {
            paid: money(d.paid, d.currency),
            total: money(d.amount, d.currency),
          })}
        </p>

        {open === d.id && (
          <div className="mt-2 flex flex-col gap-2 rounded-lg border p-3 text-sm">
            <form
              onSubmit={(e) => onPay(e, d.id)}
              className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"
            >
              <Input name="date" type="date" defaultValue={today} required />
              <Input
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder={t("paymentAmount")}
                required
              />
              <Input name="note" placeholder={t("note")} />
              <Button type="submit" disabled={pending}>
                {t("pay")}
              </Button>
            </form>
            {d.payments.length > 0 && (
              <ul className="flex flex-col gap-1 text-muted-foreground">
                {d.payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      {p.date}
                      {p.note && ` · ${p.note}`}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">
                        {money(p.amount, d.currency)}
                      </span>
                      <button
                        type="button"
                        aria-label={t("delete")}
                        className="hover:text-foreground"
                        disabled={pending}
                        onClick={() => run(() => deleteDebtPayment(p.id))}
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
                if (window.confirm(t("deleteConfirm")))
                  run(
                    () => deleteDebt(d.id),
                    () => setOpen(null),
                  );
              }}
            >
              {t("deleteDebt")}
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <section className="rounded-xl border bg-card p-5">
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
          className="mb-4 grid gap-2 rounded-lg border p-3 sm:grid-cols-2"
        >
          <Input name="creditor" placeholder={t("creditor")} required />
          <Input name="note" placeholder={t("note")} />
          <Input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder={t("amount")}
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
          <Button type="submit" disabled={pending}>
            {t("save")}
          </Button>
        </form>
      )}

      {debts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-3">{active.map(renderDebt)}</ul>
          {active.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t("noOutstanding")}
            </p>
          )}
          {settled.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                className="text-xs text-muted-foreground underline"
                aria-expanded={showSettled}
                onClick={() => setShowSettled((v) => !v)}
              >
                {showSettled
                  ? t("hideSettled")
                  : t("showSettled", { count: settled.length })}
              </button>
              {showSettled && (
                <ul className="mt-3 flex flex-col gap-3">
                  {settled.map(renderDebt)}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
