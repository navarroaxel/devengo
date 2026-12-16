"use client";

import { Menu } from "@base-ui/react/menu";
import Decimal from "decimal.js";
import { EllipsisVerticalIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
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
import { Link } from "@/i18n/navigation";
import { businessToday } from "@/lib/dates";
import { cashAmount } from "@/lib/investments/amount";
import { underlying } from "@/lib/investments/exposure";
import { canSell, validQuantity } from "@/lib/investments/sell";
import { formatMoney } from "@/lib/money";
import { saveInvestmentTxn } from "@/server/actions/investments";

/** close: sell everything. sell: part of it. buy: add to the position. */
type Mode = "close" | "sell" | "buy";

const itemClass =
  "flex cursor-pointer items-center rounded-md px-2 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground";

/**
 * Actions of a holdings row, like a broker's positions table: a red cross to
 * close the position and a menu with the rest. Account and instrument come
 * from the row, so the trade dialog only asks for date, quantity and price.
 */
export function HoldingActions({
  accountId,
  accountName,
  instrumentId,
  symbol,
  currency,
  divisor,
  held,
  lastPrice,
  priceDate,
  priceStale,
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
  /** Day of that price, and whether it is old enough for the table's warning. */
  priceDate: string | null;
  priceStale: boolean;
  locale: string;
}) {
  const t = useTranslations("Investments");
  const [mode, setMode] = useState<Mode | null>(null);
  // Kept after closing so the dialog doesn't change under its exit animation.
  const [shown, setShown] = useState<Mode>("close");
  const [date, setDate] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [fund, setFund] = useState(true);
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();
  const quantityErrorId = useId();
  const staleId = useId();

  const show = (m: Mode) => {
    setDate(businessToday());
    setQuantity(m === "close" ? held : "");
    setPrice("");
    setFund(true);
    setTried(false);
    setShown(m);
    setMode(m);
  };

  const buying = shown === "buy";
  const canHold = held !== "0";
  // Shown in the locale's format; the field itself keeps the plain value.
  // The plain string, not Number(): it keeps every digit of a large quantity.
  const heldLabel = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 8,
  }).format(held as `${number}`);
  const quantityOk = buying ? validQuantity(quantity) : canSell(quantity, held);
  // Same syntax check as the server schema, so "12." is flagged here instead of
  // failing on save with a generic toast.
  const priceOk = validQuantity(price);
  const quantityError = tried && !quantityOk && !buying;
  const staleNote = Boolean(lastPrice && priceStale && priceDate);
  const cash =
    quantityOk && priceOk
      ? cashAmount(
          {
            type: buying ? "buy" : "sell",
            // Decimal rejects the padding the validators tolerate.
            quantity: quantity.trim(),
            price: price.trim(),
          },
          divisor,
        )
      : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!quantityOk || !priceOk || !date) return;
    start(async () => {
      const r = await saveInvestmentTxn(null, {
        date,
        type: buying ? "buy" : "sell",
        accountId,
        instrumentId,
        quantity,
        price,
        fees: "",
        amount: "",
        ...(buying ? { fundWithDeposit: fund } : {}),
      });
      toast(
        r.ok
          ? t("saved")
          : "reason" in r
            ? t("saleExceedsHeld")
            : t("saveFailed"),
      );
      if (r.ok) setMode(null);
    });
  };

  return (
    // The row toggles its purchases on click, and React events cross the
    // portals of the menu and the dialog: keep every click in here from
    // reaching the row.
    <span
      className="inline-flex items-center gap-0.5"
      onClick={(e) => e.stopPropagation()}
    >
      {canHold && (
        <Button
          size="icon-xs"
          variant="ghost"
          className="text-red-600 hover:text-red-600 max-md:size-9 dark:text-red-400 dark:hover:text-red-400"
          aria-label={t("closePosition", { symbol })}
          title={t("closePosition", { symbol })}
          onClick={() => show("close")}
        >
          <XIcon />
        </Button>
      )}
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              size="icon-xs"
              variant="ghost"
              className="max-md:size-9"
              aria-label={t("moreActions", { symbol })}
              title={t("moreActions", { symbol })}
            />
          }
        >
          <EllipsisVerticalIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={4} className="isolate z-50">
            <Menu.Popup className="min-w-44 rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden">
              <Menu.Item className={itemClass} onClick={() => show("buy")}>
                {t("buyMore")}
              </Menu.Item>
              {canHold && (
                <Menu.Item className={itemClass} onClick={() => show("sell")}>
                  {t("partialSale")}
                </Menu.Item>
              )}
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              <Menu.LinkItem
                className={itemClass}
                closeOnClick
                render={
                  <Link
                    href={`/investments/transactions?accountId=${accountId}&instrumentId=${instrumentId}`}
                  />
                }
              >
                {t("showTxns")}
              </Menu.LinkItem>
              <Menu.LinkItem
                className={itemClass}
                closeOnClick
                render={
                  <Link
                    href={`/investments/asset?s=${encodeURIComponent(underlying(symbol))}`}
                  />
                }
              >
                {t("assetDetail")}
              </Menu.LinkItem>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <Dialog open={mode !== null} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(`tradeTitle.${shown}`, { symbol })}</DialogTitle>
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
                  aria-describedby={quantityError ? quantityErrorId : undefined}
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
                  aria-describedby={staleNote ? staleId : undefined}
                />
              </label>
            </div>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {buying ? (
                <span>{t("holding", { quantity: heldLabel })}</span>
              ) : (
                <button
                  type="button"
                  className="hover:text-foreground disabled:pointer-events-none"
                  disabled={quantity === held}
                  onClick={() => setQuantity(held)}
                >
                  {t("sellAll", { quantity: heldLabel })}
                </button>
              )}
              {lastPrice && (
                <button
                  type="button"
                  className="hover:text-foreground"
                  // The stored price has 8 decimals ("150.00000000"); drop the padding zeros.
                  onClick={() => setPrice(new Decimal(lastPrice).toFixed())}
                >
                  {t("useLastPrice", {
                    price: formatMoney(lastPrice, currency, locale),
                  })}
                </button>
              )}
            </div>
            {staleNote && priceDate && (
              <p
                id={staleId}
                className="text-xs text-amber-600 dark:text-amber-500"
              >
                ⚠{" "}
                {t("stalePrice", {
                  date: new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  }).format(new Date(`${priceDate}T00:00:00Z`)),
                })}
              </p>
            )}
            {quantityError && (
              <p
                id={quantityErrorId}
                role="alert"
                className="text-sm text-destructive"
              >
                {t("sellTooMuch", { quantity: heldLabel })}
              </p>
            )}
            {buying && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={fund}
                  onChange={(e) => setFund(e.target.checked)}
                />
                <span>
                  {t("fundWithDeposit")}
                  <span className="block text-muted-foreground">
                    {t("fundWithDepositHelp")}
                  </span>
                </span>
              </label>
            )}
            {cash && (
              <p className="text-sm text-muted-foreground">
                {t("cashEffect")}:{" "}
                <strong>{formatMoney(cash.toFixed(), currency, locale)}</strong>
              </p>
            )}
            <Button type="submit" size="lg" loading={pending}>
              {t(buying ? "buy" : "sell")}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </span>
  );
}
