"use client";

import { useConfirm } from "@/components/confirm-dialog";
import Decimal from "decimal.js";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { businessToday } from "@/lib/dates";
import { cashAmount } from "@/lib/investments/amount";
import { TXN_TYPES, type TxnType } from "@/lib/investments/types";
import { formatMoney, formatPrice } from "@/lib/money";
import {
  investmentTxnSchema,
  type InvestmentTxnInput,
} from "@/lib/schemas/investment";
import {
  deleteInvestmentTxn,
  createCedear,
  saveInvestmentTxn,
} from "@/server/actions/investments";
import { AmountInput } from "@/components/amount-input";
import { InstrumentCombobox } from "@/components/instrument-combobox";
import type { InstrumentOption } from "@/lib/investments/instrument-search";
import { instrumentFor } from "@/lib/investments/txn-instrument";
import { useOpenOnNewFlag } from "@/lib/use-open-on-new-flag";
import { NativeSelect } from "@/components/ui/native-select";

interface Row {
  id: string;
  date: string;
  type: TxnType;
  accountId: string;
  accountName: string;
  instrumentId: string | null;
  symbol: string | null;
  quantity: string | null;
  price: string | null;
  fees: string;
  amount: string;
  currency: string;
}
interface Account {
  id: string;
  name: string;
  currency: string;
}
interface Inst extends InstrumentOption {
  priceDivisor: number;
}

const trim = (v: string | null) =>
  v ? (v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v) : "";

export function InvestmentTxnsClient({
  rows,
  accounts,
  instruments,
  locale,
  newFlag,
  defaultAccountId,
}: {
  rows: Row[];
  accounts: Account[];
  instruments: Inst[];
  locale: string;
  /** `?new=1` (or `?new=deposit`): the phone's quick-add button lands here. */
  newFlag?: string;
  /** Account a new row starts with (the one being filtered on). */
  defaultAccountId?: string;
}) {
  const t = useTranslations("Investments");
  const ask = useConfirm();
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [pending, start] = useTransition();
  // What a new row starts as; `?new=deposit` is the crypto quick-add.
  const [newType, setNewType] = useState<InvestmentTxnInput["type"]>("buy");
  useOpenOnNewFlag(newFlag, (value) => {
    if (accounts.length === 0) return;
    setNewType(TXN_TYPES.find((x) => x === value) ?? "buy");
    setEditing("new");
  });

  return (
    <>
      <div>
        <Button
          onClick={() => {
            setNewType("buy");
            setEditing("new");
          }}
          disabled={accounts.length === 0}
        >
          {t("addTxn")}
        </Button>
        {accounts.length === 0 && (
          <span className="ml-3 text-sm text-muted-foreground">
            {t("needAccount")}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{t("emptyTxns")}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead>{t("typeLabel")}</TableHead>
                <TableHead>{t("symbol")}</TableHead>
                <TableHead className="text-right">{t("quantity")}</TableHead>
                <TableHead className="text-right">{t("price")}</TableHead>
                <TableHead>{t("account")}</TableHead>
                <TableHead className="text-right">{t("cashEffect")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{r.date}</TableCell>
                  <TableCell>{t(`txn.${r.type}`)}</TableCell>
                  <TableCell>{r.symbol ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {trim(r.quantity) || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.price ? formatPrice(r.price, r.currency, locale) : "—"}
                  </TableCell>
                  <TableCell>{r.accountName}</TableCell>
                  <TableCell
                    className={`text-right whitespace-nowrap tabular-nums ${r.amount.startsWith("-") ? "" : "text-green-600 dark:text-green-400"}`}
                  >
                    {formatMoney(r.amount, r.currency, locale)}
                  </TableCell>
                  <TableCell className="space-x-2 text-right whitespace-nowrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(r)}
                    >
                      {t("edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={async () => {
                        if (
                          !(await ask({
                            title: t("confirmDelete"),
                            confirmLabel: t("delete"),
                            destructive: true,
                          }))
                        )
                          return;
                        start(async () => {
                          const res = await deleteInvestmentTxn(r.id);
                          notify(res.ok, t("deleted"), t("deleteFailed"));
                        });
                      }}
                    >
                      {t("delete")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t("addTxn") : t("edit")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <TxnForm
              key={editing === "new" ? "new" : editing.id}
              row={editing === "new" ? null : editing}
              newType={newType}
              defaultAccountId={defaultAccountId}
              accounts={accounts}
              instruments={instruments}
              locale={locale}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function TxnForm({
  row,
  newType,
  defaultAccountId,
  accounts,
  instruments,
  locale,
  onDone,
}: {
  row: Row | null;
  newType: InvestmentTxnInput["type"];
  defaultAccountId?: string;
  accounts: Account[];
  instruments: Inst[];
  locale: string;
  onDone: () => void;
}) {
  const t = useTranslations("Investments");
  const isTradeRow =
    row &&
    (row.type === "buy" || row.type === "sell" || row.type === "interest");
  const form = useForm<InvestmentTxnInput>({
    resolver: zodResolver(investmentTxnSchema),
    defaultValues: row
      ? {
          date: row.date,
          type: row.type,
          accountId: row.accountId,
          instrumentId: row.instrumentId,
          quantity: trim(row.quantity),
          price: trim(row.price),
          fees:
            row.fees === "0" || /^0\.0+$/.test(row.fees) ? "" : trim(row.fees),
          // Non-trade rows store the net amount; show the gross entered value.
          amount: isTradeRow
            ? ""
            : trim(new Decimal(row.amount).abs().toFixed()),
        }
      : {
          date: businessToday(),
          type: newType,
          accountId:
            accounts.find((a) => a.id === defaultAccountId)?.id ??
            accounts[0]?.id ??
            "",
          // Empty on purpose: the picker is a search box, not a list to scroll.
          instrumentId: null,
          quantity: "",
          price: "",
          fees: "",
          amount: "",
          fundWithDeposit: true,
        },
  });
  const [type, instrumentId, quantity, price, fees, amount] = useWatch({
    control: form.control,
    name: ["type", "instrumentId", "quantity", "price", "fees", "amount"],
  });
  const isTrade = type === "buy" || type === "sell";
  const isInterest = type === "interest";
  const needsInstrument = [
    "buy",
    "sell",
    "dividend",
    "coupon",
    "amortization",
    "interest",
  ].includes(type);
  // Instruments created from the search below, until the page data catches up.
  const [added, setAdded] = useState<Inst[]>([]);
  const all = [
    ...instruments,
    ...added.filter((a) => !instruments.some((i) => i.id === a.id)),
  ];
  const inst = all.find((i) => i.id === instrumentId);

  // Live preview of the cash effect that will be stored.
  const preview = useMemo(() => {
    try {
      return cashAmount(
        { type, quantity, price, fees, amount },
        inst?.priceDivisor ?? 1,
      );
    } catch {
      return null;
    }
  }, [type, quantity, price, fees, amount, inst]);

  const submit = form.handleSubmit(async (values) => {
    const r = await saveInvestmentTxn(row?.id ?? null, {
      ...values,
      instrumentId: instrumentFor(values.type, values.instrumentId),
    });
    notify(
      r.ok,
      t("saved"),
      "reason" in r ? t("saleExceedsHeld") : t("saveFailed"),
    );
    if (r.ok) onDone();
  });
  const errs = form.formState.errors;

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("typeLabel")}
          <NativeSelect {...form.register("type")}>
            {TXN_TYPES.map((x) => (
              <option key={x} value={x}>
                {t(`txn.${x}`)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("date")}
          <Input type="date" {...form.register("date")} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t("account")}
        <NativeSelect {...form.register("accountId")}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </NativeSelect>
      </label>
      {(needsInstrument || type === "fee") && (
        <label className="flex flex-col gap-1 text-sm">
          {t("instrument")}
          <Controller
            control={form.control}
            name="instrumentId"
            render={({ field }) => (
              <InstrumentCombobox
                instruments={all}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                inputRef={field.ref}
                required={needsInstrument}
                invalid={!!errs.instrumentId}
                placeholder={t("searchInstrument")}
                emptyLabel={t("noInstrumentMatch")}
                onCreate={
                  type === "buy" || type === "sell"
                    ? {
                        label: (typed) =>
                          t("createCedear", {
                            symbol: typed.toUpperCase().replace(/\.AR$/, ""),
                          }),
                        run: async (typed) => {
                          const r = await createCedear(typed);
                          if (!r.ok) {
                            toast.error(
                              r.error === "unavailable"
                                ? t("createCedearUnavailable")
                                : t("createCedearUnknown", {
                                    symbol: typed.toUpperCase(),
                                  }),
                            );
                            return;
                          }
                          setAdded((a) => [
                            ...a,
                            r.instrument,
                            ...(r.underlying ? [r.underlying] : []),
                          ]);
                          field.onChange(r.instrument.id);
                          toast.success(
                            r.underlying
                              ? t("cedearCreatedWithUnderlying", {
                                  symbol: r.instrument.symbol,
                                  underlying: r.underlying.symbol,
                                })
                              : t("cedearCreated", {
                                  symbol: r.instrument.symbol,
                                }),
                          );
                        },
                      }
                    : undefined
                }
              />
            )}
          />
        </label>
      )}
      {isInterest ? (
        <label className="flex flex-col gap-1 text-sm">
          {t("interestQuantity")}
          <Input
            {...form.register("quantity")}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!errs.quantity}
          />
        </label>
      ) : isTrade ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm">
            {t("quantity")}
            <Input
              {...form.register("quantity")}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={!!errs.quantity}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("price")}
            {inst && inst.priceDivisor !== 1 && (
              <span className="text-xs text-muted-foreground">
                {t("per", { n: inst.priceDivisor })}
              </span>
            )}
            <Controller
              control={form.control}
              name="price"
              render={({ field }) => (
                <AmountInput
                  name={field.name}
                  value={field.value ?? ""}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  aria-invalid={!!errs.price}
                />
              )}
            />
          </label>
        </div>
      ) : (
        <label className="flex flex-col gap-1 text-sm">
          {t("amount")}
          <Controller
            control={form.control}
            name="amount"
            render={({ field }) => (
              <AmountInput
                name={field.name}
                value={field.value ?? ""}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
                aria-invalid={!!errs.amount}
              />
            )}
          />
        </label>
      )}
      {/* Fees aren't entered for new rows; shown only to edit existing/imported ones. */}
      {row && Number(row.fees) > 0 && (
        <label className="flex flex-col gap-1 text-sm">
          {t("fees")}
          <Controller
            control={form.control}
            name="fees"
            render={({ field }) => (
              <AmountInput
                name={field.name}
                value={field.value ?? ""}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
              />
            )}
          />
        </label>
      )}
      {!row && type === "buy" && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            {...form.register("fundWithDeposit")}
          />
          <span>
            {t("fundWithDeposit")}
            <span className="block text-muted-foreground">
              {t("fundWithDepositHelp")}
            </span>
          </span>
        </label>
      )}
      {preview && !preview.isZero() && (
        <p className="text-sm text-muted-foreground">
          {t("cashEffect")}:{" "}
          <strong>
            {formatMoney(
              preview.toFixed(),
              inst?.currency ??
                accounts.find((a) => a.id === form.getValues("accountId"))
                  ?.currency ??
                "ARS",
              locale,
            )}
          </strong>
        </p>
      )}
      <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
        {t("save")}
      </Button>
    </form>
  );
}
