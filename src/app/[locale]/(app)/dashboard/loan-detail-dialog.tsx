"use client";

import { useConfirm } from "@/components/confirm-dialog";
import Decimal from "decimal.js";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { loanKey, type LoanView } from "@/lib/loans";
import { formatMoney } from "@/lib/money";
import {
  addLoanPayment,
  deleteLoan,
  deleteLoanPayment,
} from "@/server/actions/loans";
import { useLoanRun } from "./use-loan-run";
import { AmountInput } from "@/components/amount-input";

export function LoanDetailDialog({
  loan,
  locale,
  today,
  onClose,
}: {
  loan: LoanView | null;
  locale: string;
  today: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={loan !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {loan && (
          <LoanDetail
            key={loan.id}
            loan={loan}
            locale={locale}
            today={today}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LoanDetail({
  loan: l,
  locale,
  today,
  onClose,
}: {
  loan: LoanView;
  locale: string;
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations("Loans");
  const ask = useConfirm();
  const { pending, run } = useLoanRun();
  const money = (v: string) => formatMoney(v, l.currency, locale);
  const label = (key: string) => t(loanKey(key, l.direction));
  const pct = new Decimal(l.paid)
    .div(l.principal)
    .times(100)
    .toDecimalPlaces(0)
    .clamp(0, 100)
    .toNumber();
  const progress = t(loanKey("progress", l.direction), {
    paid: money(l.paid),
    total: money(l.principal),
  });

  const onPay = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    run(
      () =>
        addLoanPayment({
          loanId: l.id,
          date: f.get("date"),
          amount: f.get("amount"),
          notes: f.get("notes") ?? "",
        }),
      () => form.reset(),
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {l.counterparty} · {t(l.direction)}
        </DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-4 text-sm">
        {l.notes && <p className="text-muted-foreground">{l.notes}</p>}
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span>{progress}</span>
            <span className="tabular-nums">{money(l.outstanding)}</span>
          </div>
          <div
            className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={progress}
          >
            <div
              className="h-full rounded-full bg-emerald-600"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <form onSubmit={onPay} className="grid gap-2 sm:grid-cols-2">
          <Input name="date" type="date" defaultValue={today} required />
          <AmountInput
            name="amount"
            placeholder={label("paymentAmount")}
            required
            autoFocus
          />
          <Input
            name="notes"
            placeholder={t("notes")}
            className="sm:col-span-2"
          />
          <Button type="submit" loading={pending} className="sm:col-span-2">
            {label("pay")}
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
                  <span className="tabular-nums">{money(p.amount)}</span>
                  <button
                    type="button"
                    aria-label={label("delete")}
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
          onClick={async () => {
            const ok = await ask({
              title: label("deleteConfirm"),
              confirmLabel: label("deleteLoan"),
              destructive: true,
            });
            if (ok) run(() => deleteLoan(l.id), onClose);
          }}
        >
          {label("deleteLoan")}
        </button>
      </div>
    </>
  );
}
