"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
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
import { businessToday } from "@/lib/dates";
import { RECURRENCES, billSchema, type BillInput } from "@/lib/schemas/bill";
import { deleteBill, saveBill } from "@/server/actions/bills";
import { AmountInput } from "@/components/amount-input";
import { NativeSelect } from "@/components/ui/native-select";

interface BillRow {
  id: string;
  name: string;
  categoryId: string | null;
  accountId: string | null;
  currency: string;
  expectedAmount: string | null;
  recurrence: BillInput["recurrence"];
  startDate: string;
  intervalMonths: number;
  rrule: string | null;
  remindDaysBefore: number[];
  isActive: boolean;
  notes: string | null;
}

const trimZeros = (v: string) =>
  v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;

export function BillsManager({
  bills,
  accounts,
  categories,
  currencies,
}: {
  bills: BillRow[];
  accounts: { id: string; name: string; currency: string }[];
  categories: { id: string; name: string }[];
  currencies: string[];
}) {
  const t = useTranslations("Bills");
  const ask = useConfirm();
  const [editing, setEditing] = useState<BillRow | "new" | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <div>
        <Button onClick={() => setEditing("new")}>{t("addBill")}</Button>
      </div>
      {bills.length === 0 && (
        <p className="text-muted-foreground">{t("noBills")}</p>
      )}
      {bills.map((b) => (
        <div
          key={b.id}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 ${b.isActive ? "" : "opacity-50"}`}
        >
          <div>
            <div className="font-medium">{b.name}</div>
            <div className="text-sm text-muted-foreground">
              {t(`recurrence.${b.recurrence}`)} · {b.startDate} · {b.currency}
              {b.expectedAmount
                ? ` ${trimZeros(b.expectedAmount)}`
                : ` · ${t("amountVaries")}`}
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(b)}>
              {t("edit")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={async () => {
                if (
                  !(await ask({
                    title: t("confirmDeleteBill"),
                    confirmLabel: t("delete"),
                    destructive: true,
                  }))
                )
                  return;
                start(async () => {
                  const r = await deleteBill(b.id);
                  notify(r.ok, t("deleted"), t("actionFailed"));
                });
              }}
            >
              {t("delete")}
            </Button>
          </div>
        </div>
      ))}
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t("addBill") : t("edit")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <BillForm
              key={editing === "new" ? "new" : editing.id}
              row={editing === "new" ? null : editing}
              accounts={accounts}
              categories={categories}
              currencies={currencies}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function BillForm({
  row,
  accounts,
  categories,
  currencies,
  onDone,
}: {
  row: BillRow | null;
  accounts: { id: string; name: string; currency: string }[];
  categories: { id: string; name: string }[];
  currencies: string[];
  onDone: () => void;
}) {
  const t = useTranslations("Bills");
  const form = useForm<BillInput>({
    resolver: zodResolver(billSchema),
    defaultValues: row
      ? {
          name: row.name,
          categoryId: row.categoryId,
          accountId: row.accountId,
          currency: row.currency,
          expectedAmount: row.expectedAmount
            ? trimZeros(row.expectedAmount)
            : "",
          recurrence: row.recurrence,
          startDate: row.startDate,
          intervalMonths: row.intervalMonths,
          rrule: row.rrule ?? "",
          remindDays: row.remindDaysBefore.join(", "),
          isActive: row.isActive,
          notes: row.notes ?? "",
        }
      : {
          name: "",
          categoryId: null,
          accountId: null,
          currency: currencies.includes("ARS") ? "ARS" : currencies[0],
          expectedAmount: "",
          recurrence: "monthly",
          startDate: businessToday(),
          intervalMonths: 1,
          rrule: "",
          remindDays: "5, 1",
          isActive: true,
          notes: "",
        },
  });
  const recurrence = useWatch({ control: form.control, name: "recurrence" });
  const currency = useWatch({ control: form.control, name: "currency" });
  const nullable = { setValueAs: (v: string) => (v === "" ? null : v) };

  const submit = form.handleSubmit(async (values) => {
    const r = await saveBill(row?.id ?? null, values);
    if (r.ok) {
      toast.success(t("saved"));
      onDone();
    } else {
      const e = (r as { error?: string }).error;
      toast.error(
        e === "rrule"
          ? t("badRrule")
          : e === "accountCurrency"
            ? t("accountCurrencyMismatch")
            : t("actionFailed"),
      );
    }
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {t("name")}
        <Input
          {...form.register("name")}
          aria-invalid={!!form.formState.errors.name}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("currency")}
          <NativeSelect size="sm" {...form.register("currency")}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("expectedAmount")}
          <Controller
            control={form.control}
            name="expectedAmount"
            render={({ field }) => (
              <AmountInput
                name={field.name}
                value={field.value ?? ""}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                ref={field.ref}
                placeholder={t("amountVaries")}
              />
            )}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t("recurrenceLabel")}
        <NativeSelect size="sm" {...form.register("recurrence")}>
          {RECURRENCES.map((r) => (
            <option key={r} value={r}>
              {t(`recurrence.${r}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("firstDue")}
          <Input type="date" {...form.register("startDate")} />
        </label>
        {recurrence === "every_n_months" && (
          <label className="flex flex-col gap-1 text-sm">
            {t("everyMonths")}
            <Input
              type="number"
              min={1}
              max={24}
              {...form.register("intervalMonths", { valueAsNumber: true })}
            />
          </label>
        )}
      </div>
      {recurrence === "rrule" && (
        <label className="flex flex-col gap-1 text-sm">
          {t("rrule")}
          <Input
            {...form.register("rrule")}
            placeholder="FREQ=MONTHLY;BYMONTHDAY=10"
          />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm">
        {t("defaultAccount")}
        <NativeSelect size="sm" {...form.register("accountId", nullable)}>
          <option value="">—</option>
          {accounts
            .filter((a) => a.currency === currency)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </NativeSelect>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("category")}
        <NativeSelect size="sm" {...form.register("categoryId", nullable)}>
          <option value="">—</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("remindDays")}
        <Input
          {...form.register("remindDays")}
          placeholder="5, 1"
          aria-invalid={!!form.formState.errors.remindDays}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("notes")}
        <Input {...form.register("notes")} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" {...form.register("isActive")} />
        {t("active")}
      </label>
      <Button type="submit" loading={form.formState.isSubmitting}>
        {t("save")}
      </Button>
    </form>
  );
}
