"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { businessToday } from "@/lib/dates";
import {
  transactionSchema,
  type TransactionInput,
} from "@/lib/schemas/transaction";
import { enqueue } from "@/lib/offline-queue";
import { saveTransaction } from "@/server/actions/transactions";
import type { AccountOpt, CategoryOpt, TxRow } from "./transactions-client";
import { AmountInput } from "@/components/amount-input";

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-base";
const LAST_ACCOUNT = "devengo.lastAccount";
const LAST_CATEGORY = "devengo.lastCategory";

// Quick-add: amount -> category -> account. Last account/category are remembered.
export function TransactionForm({
  row,
  accounts,
  categories,
  onDone,
}: {
  row: TxRow | null;
  accounts: AccountOpt[];
  categories: CategoryOpt[];
  onDone: () => void;
}) {
  const t = useTranslations("Transactions");
  const usable = accounts.filter((a) => a.isActive || a.id === row?.accountId);

  const form = useForm<TransactionInput>({
    resolver: zodResolver(transactionSchema),
    defaultValues: row
      ? {
          date: row.date,
          accountId: row.accountId,
          categoryId: row.categoryId,
          type: row.amount.startsWith("-") ? "expense" : "income",
          amount: row.amount
            .replace(/^-/, "")
            .replace(/(\.\d*?)0+$/, "$1")
            .replace(/\.$/, ""),
          description: row.description,
        }
      : {
          date: businessToday(),
          accountId: usable[0]?.id ?? "",
          categoryId: null,
          type: "expense",
          amount: "",
          description: "",
        },
  });
  const type = useWatch({ control: form.control, name: "type" });
  const accountId = useWatch({ control: form.control, name: "accountId" });

  useEffect(() => {
    if (row) return;
    const acc = localStorage.getItem(LAST_ACCOUNT);
    if (acc && usable.some((a) => a.id === acc))
      form.setValue("accountId", acc);
    const cat = localStorage.getItem(LAST_CATEGORY);
    if (cat && categories.some((c) => c.id === cat && c.kind === "expense"))
      form.setValue("categoryId", cat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = form.handleSubmit(async (values) => {
    let r: { ok: boolean };
    try {
      r = await saveTransaction(row?.id ?? null, values);
    } catch {
      // Network failure: keep new entries on the device and sync later.
      if (row) {
        toast(t("saveFailed"));
        return;
      }
      enqueue(values);
      toast(t("savedOffline"));
      onDone();
      return;
    }
    toast(r.ok ? t("saved") : t("saveFailed"));
    if (!r.ok) return;
    if (!row) {
      localStorage.setItem(LAST_ACCOUNT, values.accountId);
      if (values.categoryId)
        localStorage.setItem(LAST_CATEGORY, values.categoryId);
    }
    onDone();
  });

  const currency = usable.find((a) => a.id === accountId)?.currency;

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {(["expense", "income"] as const).map((v) => (
          <Button
            key={v}
            type="button"
            variant={type === v ? "default" : "outline"}
            onClick={() => {
              form.setValue("type", v);
              form.setValue("categoryId", null);
            }}
          >
            {t(v)}
          </Button>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t("amount")} {currency && `(${currency})`}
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
              autoFocus
              className="h-12 text-2xl"
              aria-invalid={!!form.formState.errors.amount}
            />
          )}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("category")}
        <select
          className={selectClass}
          {...form.register("categoryId", {
            setValueAs: (v) => (v === "" ? null : v),
          })}
        >
          <option value="">—</option>
          {categories
            .filter((c) => c.kind === type)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("account")}
        <select className={selectClass} {...form.register("accountId")}>
          {usable.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      </label>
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
      <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>
        {t("save")}
      </Button>
    </form>
  );
}
