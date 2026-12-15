"use client";

import { ArrowDownLeft, ArrowUpRight, type LucideIcon } from "lucide-react";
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
import { AmountInput } from "@/components/amount-input";

const DIRECTIONS: LoanDirection[] = ["borrowed", "lent"];

// Money leaving (I owe) or coming back to me (owed to me): red and green, like
// the negative and positive figures elsewhere, so the choice is easy to see.
// The label keeps the normal text colour: red or green text on the tint does
// not reach 4.5:1 contrast, so the colour lives in the icon, border and fill.
const DIRECTION_STYLE: Record<
  LoanDirection,
  { Icon: LucideIcon; icon: string; selected: string }
> = {
  borrowed: {
    Icon: ArrowUpRight,
    icon: "text-destructive",
    selected: "peer-checked:border-destructive peer-checked:bg-destructive/15",
  },
  lent: {
    Icon: ArrowDownLeft,
    icon: "text-emerald-600",
    selected: "peer-checked:border-emerald-600 peer-checked:bg-emerald-600/15",
  },
};

/**
 * Two buttons instead of a dropdown: both options are in view and one click
 * picks. They are radios named "direction", so FormData reads them like the
 * old select, and they start on the default every time the dialog opens.
 */
function DirectionToggle() {
  const t = useTranslations("Loans");
  return (
    <fieldset className="flex flex-col gap-1 text-sm">
      <legend className="mb-1">{t("direction")}</legend>
      <div className="grid grid-cols-2 gap-2">
        {DIRECTIONS.map((d) => {
          const { Icon, icon, selected } = DIRECTION_STYLE[d];
          return (
            <label key={d} className="cursor-pointer">
              <input
                type="radio"
                name="direction"
                value={d}
                defaultChecked={d === "borrowed"}
                className="peer sr-only"
              />
              <span
                className={`flex h-10 items-center justify-center gap-2 rounded-lg border border-input transition-colors peer-checked:font-medium peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:bg-muted ${selected}`}
              >
                <Icon className={`size-4 ${icon}`} aria-hidden />
                {t(d)}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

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
          <DirectionToggle />
          <label className="flex flex-col gap-1 text-sm">
            {t("counterparty")}
            <Input name="counterparty" required autoFocus />
          </label>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t("principal")}
              <AmountInput name="principal" required />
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
          <Button type="submit" size="lg" loading={pending}>
            {t("save")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
