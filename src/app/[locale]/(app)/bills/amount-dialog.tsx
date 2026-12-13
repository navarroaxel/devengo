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
import { setOccurrenceAmount } from "@/server/actions/bills";

export interface AmountTarget {
  id: string;
  name: string;
  currency: string;
  amount: string | null;
}

const trimZeros = (v: string) =>
  v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;

// Only the occurrence's own amount: expected amount stays the fallback.
export function AmountDialog({
  target,
  onClose,
}: {
  target: AmountTarget | null;
  onClose: (id: string) => void;
}) {
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(o) => !o && target && onClose(target.id)}
    >
      <DialogContent>
        {target && (
          <AmountForm
            key={target.id}
            target={target}
            onClose={() => onClose(target.id)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AmountForm({
  target,
  onClose,
}: {
  target: AmountTarget;
  onClose: () => void;
}) {
  const t = useTranslations("Bills");
  const [amount, setAmount] = useState(
    target.amount ? trimZeros(target.amount) : "",
  );
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      // A rejected request would reach the route error boundary and drop
      // the draft; keep the editor open instead.
      try {
        const r = await setOccurrenceAmount({
          occurrenceId: target.id,
          amount: amount.trim(),
        });
        toast(r.ok ? t("amountSaved") : t("amountFailed"));
        if (r.ok) onClose();
      } catch {
        toast(t("amountFailed"));
      }
    });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("setAmountTitle", { name: target.name })}</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          {t("actualAmount")} ({target.currency})
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            className="h-12 text-2xl"
          />
        </label>
        <p className="text-sm text-muted-foreground">{t("setAmountHelp")}</p>
        <Button
          size="lg"
          onClick={save}
          disabled={pending || !/^(\d+([.,]\d{1,8})?)?$/.test(amount.trim())}
        >
          {t("save")}
        </Button>
      </div>
    </>
  );
}
