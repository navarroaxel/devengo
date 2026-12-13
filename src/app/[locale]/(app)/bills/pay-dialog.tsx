"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { businessToday } from "@/lib/dates";
import { payOccurrence } from "@/server/actions/bills";

export interface PayTarget {
  id: string;
  name: string;
  currency: string;
  amount: string | null;
  expectedAmount: string | null;
  defaultAccountId: string | null;
}
export interface PayAccount {
  id: string;
  name: string;
  currency: string;
}

const trimZeros = (v: string) =>
  v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;

// Prefilled from the bill, so paying is: tap Pay, tap Confirm.
export function PayDialog({
  target,
  accounts,
  onClose,
}: {
  target: PayTarget | null;
  accounts: PayAccount[];
  onClose: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {target && (
          <PayForm
            key={target.id}
            target={target}
            accounts={accounts}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PayForm({
  target,
  accounts,
  onClose,
}: {
  target: PayTarget;
  accounts: PayAccount[];
  onClose: () => void;
}) {
  const t = useTranslations("Bills");
  const usable = accounts.filter((a) => a.currency === target.currency);
  const initialAccount =
    usable.find((a) => a.id === target.defaultAccountId)?.id ??
    usable[0]?.id ??
    "";
  const known = target.amount ?? target.expectedAmount;
  const [amount, setAmount] = useState(known ? trimZeros(known) : "");
  const [accountId, setAccountId] = useState(initialAccount);
  const [date, setDate] = useState(businessToday());
  const [pending, start] = useTransition();

  const confirm = () =>
    start(async () => {
      const r = await payOccurrence({
        occurrenceId: target.id,
        amount,
        date,
        accountId,
      });
      toast(r.ok ? t("paidToast") : t("payFailed"));
      if (r.ok) onClose();
    });

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {t("pay")}: {target.name}
        </DialogTitle>
      </DialogHeader>
      {usable.length === 0 ? (
        <p className="text-sm text-destructive">
          {t("noAccountForCurrency", { currency: target.currency })}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            {t("actualAmount")} ({target.currency})
            <Input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              autoFocus={!known}
              className="h-12 text-2xl"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("payFrom")}
            <select
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-base"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              {usable.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("paidOn")}
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <Button
            size="lg"
            onClick={confirm}
            disabled={
              pending || !/^\d+([.,]\d+)?$/.test(amount.trim()) || !accountId
            }
          >
            {t("confirmPay")}
          </Button>
        </div>
      )}
    </>
  );
}
