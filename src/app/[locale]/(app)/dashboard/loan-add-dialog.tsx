"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { LoanDirection } from "@/lib/loans";
import { saveLoan } from "@/server/actions/loans";
import { useLoanRun } from "./use-loan-run";

const DIRECTIONS: LoanDirection[] = ["borrowed", "lent"];

export function LoanAddDialog({
  open,
  onClose,
  today,
}: {
  open: boolean;
  onClose: () => void;
  today: string;
}) {
  const t = useTranslations("Loans");
  const { pending, run } = useLoanRun();

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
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
      onClose,
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("addTitle")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            {t("direction")}
            <select
              name="direction"
              defaultValue="borrowed"
              className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
            >
              {DIRECTIONS.map((d) => (
                <option key={d} value={d}>
                  {t(d)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("counterparty")}
            <Input name="counterparty" required autoFocus />
          </label>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t("principal")}
              <Input
                name="principal"
                inputMode="decimal"
                autoComplete="off"
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("currency")}
              <select
                name="currency"
                defaultValue="USD"
                className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
              >
                <option value="USD">USD</option>
                <option value="ARS">ARS</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            {t("date")}
            <Input name="date" type="date" defaultValue={today} required />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("notes")}
            <Input name="notes" />
          </label>
          <Button type="submit" size="lg" disabled={pending}>
            {t("save")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
