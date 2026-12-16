"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AmountInput } from "@/components/amount-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { businessToday } from "@/lib/dates";
import { cashAmount } from "@/lib/investments/amount";
import { canSell } from "@/lib/investments/sell";
import { formatMoney } from "@/lib/money";
import { saveInvestmentTxn } from "@/server/actions/investments";

/**
 * Sell button of a holdings row. Account and instrument come from the row, so
 * the dialog only asks for date, quantity and price. The quantity starts as
 * the whole position: closing it is the common case, and it can be lowered.
 */
export function SellHolding({
  accountId,
  accountName,
  instrumentId,
  symbol,
  currency,
  divisor,
  held,
  lastPrice,
  locale,
}: {
  accountId: string;
  accountName: string;
  instrumentId: string;
  symbol: string;
  currency: string;
  divisor: number;
  /** Quantity held, plain ("12.5"). */
  held: string;
  /** Latest known price, plain; offered as a shortcut, never assumed. */
  lastPrice: string | null;
  locale: string;
}) {
  const t = useTranslations("Investments");
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();

  const show = () => {
    setDate(businessToday());
    setQuantity(held);
    setPrice("");
    setTried(false);
    setOpen(true);
  };

  // Shown in the locale's format; the field itself keeps the plain value.
  const heldLabel = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 8,
  }).format(Number(held));
  const quantityOk = canSell(quantity, held);
  const priceOk = Number(price) > 0;
  const proceeds =
    quantityOk && priceOk
      ? cashAmount({ type: "sell", quantity, price }, divisor)
      : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!quantityOk || !priceOk || !date) return;
    start(async () => {
      const r = await saveInvestmentTxn(null, {
        date,
        type: "sell",
        accountId,
        instrumentId,
        quantity,
        price,
        fees: "",
        amount: "",
      });
      toast(r.ok ? t("saved") : t("saveFailed"));
      if (r.ok) setOpen(false);
    });
  };

  return (
    // The row toggles its purchases on click, and React events cross the
    // dialog's portal: keep every click in here from reaching the row.
    <span onClick={(e) => e.stopPropagation()}>
      <Button size="xs" variant="outline" onClick={show}>
        {t("sell")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("sellTitle", { symbol })}</DialogTitle>
            <DialogDescription>{accountName}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              {t("date")}
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-invalid={tried && !date}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-sm">
                {t("quantity")}
                <Input
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={tried && !quantityOk}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span>
                  {t("price")}
                  {divisor !== 1 && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      {t("per", { n: divisor })}
                    </span>
                  )}
                </span>
                <AmountInput
                  value={price}
                  onValueChange={setPrice}
                  aria-invalid={tried && !priceOk}
                />
              </label>
            </div>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <button
                type="button"
                className="hover:text-foreground disabled:pointer-events-none"
                disabled={quantity === held}
                onClick={() => setQuantity(held)}
              >
                {t("sellAll", { quantity: heldLabel })}
              </button>
              {lastPrice && (
                <button
                  type="button"
                  className="hover:text-foreground"
                  onClick={() => setPrice(lastPrice)}
                >
                  {t("useLastPrice", {
                    price: formatMoney(lastPrice, currency, locale),
                  })}
                </button>
              )}
            </div>
            {tried && !quantityOk && (
              <p className="text-sm text-destructive">
                {t("sellTooMuch", { quantity: heldLabel })}
              </p>
            )}
            {proceeds && (
              <p className="text-sm text-muted-foreground">
                {t("cashEffect")}:{" "}
                <strong>
                  {formatMoney(proceeds.toFixed(), currency, locale)}
                </strong>
              </p>
            )}
            <Button type="submit" size="lg" loading={pending}>
              {t("sell")}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </span>
  );
}
