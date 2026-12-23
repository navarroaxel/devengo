"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addDays, MAX_OCCURRENCE_SHIFT_DAYS } from "@/lib/bills/recurrence";
import { updateOccurrence } from "@/server/actions/bills";
import { AmountInput } from "@/components/amount-input";

export interface EditTarget {
  id: string;
  name: string;
  currency: string;
  dueDate: string;
  scheduledDate: string | null;
  amount: string | null;
}

const trimZeros = (v: string) =>
  v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;

// Only this occurrence: the bill's schedule and expected amount stay as they are.
export function EditDialog({
  target,
  onClose,
}: {
  target: EditTarget | null;
  onClose: (id: string) => void;
}) {
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(o) => !o && target && onClose(target.id)}
    >
      <DialogContent>
        {target && (
          <EditForm
            key={target.id}
            target={target}
            onClose={() => onClose(target.id)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditForm({
  target,
  onClose,
}: {
  target: EditTarget;
  onClose: () => void;
}) {
  const t = useTranslations("Bills");
  const [amount, setAmount] = useState(
    target.amount ? trimZeros(target.amount) : "",
  );
  const [dueDate, setDueDate] = useState(target.dueDate);
  const generated = target.scheduledDate ?? target.dueDate;
  const min = addDays(generated, -MAX_OCCURRENCE_SHIFT_DAYS);
  const max = addDays(generated, MAX_OCCURRENCE_SHIFT_DAYS);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      // A rejected request would reach the route error boundary and drop
      // the draft; keep the editor open instead.
      try {
        const r = await updateOccurrence({
          occurrenceId: target.id,
          amount: amount.trim(),
          dueDate,
        });
        notify(
          r.ok,
          t("occurrenceSaved"),
          t(
            r.error === "dateTaken" || r.error === "outOfRange"
              ? r.error
              : "occurrenceFailed",
          ),
        );
        if (r.ok) onClose();
      } catch {
        toast.error(t("occurrenceFailed"));
      }
    });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("editTitle", { name: target.name })}</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          {t("dueDate")}
          <Input
            type="date"
            min={min}
            max={max}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("actualAmount")} ({target.currency})
          <AmountInput
            value={amount}
            onValueChange={setAmount}
            className="h-12 text-2xl"
          />
        </label>
        <p className="text-sm text-muted-foreground">{t("editHelp")}</p>
        <Button
          size="lg"
          onClick={save}
          loading={pending}
          disabled={
            !dueDate ||
            dueDate < min ||
            dueDate > max ||
            !/^(\d+([.,]\d{1,8})?)?$/.test(amount.trim())
          }
        >
          {t("save")}
        </Button>
      </div>
    </>
  );
}
