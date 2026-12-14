"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Decimal from "decimal.js";
import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPlain, separatorsFor } from "@/lib/amount-mask";
import { businessToday } from "@/lib/dates";
import { transferSchema, type TransferInput } from "@/lib/schemas/transaction";
import { createTransfer } from "@/server/actions/transactions";
import type { AccountOpt } from "./transactions-client";
import { AmountInput } from "@/components/amount-input";

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-base";

// Covers account-to-account moves and currency buys (e.g. ARS -> USD MEP).
export function TransferForm({
  accounts,
  onDone,
}: {
  accounts: AccountOpt[];
  onDone: () => void;
}) {
  const t = useTranslations("Transactions");
  const locale = useLocale();
  const form = useForm<TransferInput>({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      date: businessToday(),
      fromAccountId: accounts[0]?.id ?? "",
      toAccountId: accounts[1]?.id ?? "",
      amountOut: "",
      amountIn: "",
      description: "",
    },
  });
  const [from, to, out, inn] = useWatch({
    control: form.control,
    name: ["fromAccountId", "toAccountId", "amountOut", "amountIn"],
  });
  const fromCur = accounts.find((a) => a.id === from)?.currency;
  const toCur = accounts.find((a) => a.id === to)?.currency;
  const sameCur = fromCur === toCur;

  // Same currency: what arrives equals what was sent.
  useEffect(() => {
    if (sameCur) form.setValue("amountIn", out);
  }, [sameCur, out, form]);

  let rate: string | null = null;
  try {
    const o = new Decimal(out.replace(",", "."));
    const i = new Decimal(inn.replace(",", "."));
    if (!sameCur && o.gt(0) && i.gt(0))
      // Same separators as the amount fields: 1.685,00 in Spanish.
      rate = formatPlain(
        (fromCur === "ARS" ? o.div(i) : i.div(o)).toFixed(2),
        separatorsFor(locale),
      );
  } catch {
    rate = null;
  }

  const submit = form.handleSubmit(async (values) => {
    // Same currency: the amount received equals the amount sent.
    const payload = sameCur
      ? { ...values, amountIn: values.amountOut }
      : values;
    const r = await createTransfer(payload);
    toast(r.ok ? t("saved") : t("saveFailed"));
    if (r.ok) onDone();
  });

  const accountSelect = (name: "fromAccountId" | "toAccountId") => (
    <select className={selectClass} {...form.register(name)}>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} ({a.currency})
        </option>
      ))}
    </select>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {t("from")}
        {accountSelect("fromAccountId")}
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("to")}
        {accountSelect("toAccountId")}
        {form.formState.errors.toAccountId && (
          <span className="text-destructive">{t("sameAccount")}</span>
        )}
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("amountSent")} ({fromCur})
        <Controller
          control={form.control}
          name="amountOut"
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
      {!sameCur && (
        <label className="flex flex-col gap-1 text-sm">
          {t("amountReceived")} ({toCur})
          <Controller
            control={form.control}
            name="amountIn"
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
          {rate && (
            <span className="text-muted-foreground">
              {t("impliedRate", { rate })}
            </span>
          )}
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("date")}
          <Input type="date" {...form.register("date")} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("description")}
          <Input {...form.register("description")} />
        </label>
      </div>
      <Button type="submit" size="lg" loading={form.formState.isSubmitting}>
        {t("save")}
      </Button>
    </form>
  );
}
