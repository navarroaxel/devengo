"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import Decimal from "decimal.js";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { notify } from "@/lib/notify";
import { AmountInput } from "@/components/amount-input";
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
import {
  ACCOUNT_TYPES,
  accountSchema,
  type AccountInput,
} from "@/lib/schemas/account";
import { adjustmentFor } from "@/lib/balance";
import { formatMoney } from "@/lib/money";
import {
  adjustBalance,
  deleteAccount,
  saveAccount,
} from "@/server/actions/accounts";
import { NativeSelect } from "@/components/ui/native-select";

interface Row extends Omit<AccountInput, "institution"> {
  id: string;
  institution: string | null;
  /** The balance to check against the real one; null where it cannot be. */
  balance: string | null;
}

export function AccountsManager({
  accounts,
  currencies,
}: {
  accounts: Row[];
  currencies: string[];
}) {
  const t = useTranslations("Accounts");
  const ask = useConfirm();
  const locale = useLocale();
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [adjusting, setAdjusting] = useState<Row | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <div>
        <Button onClick={() => setEditing("new")}>{t("add")}</Button>
      </div>
      {accounts.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              {/* On a phone the balance matters more than these: it already
                  carries the currency. */}
              <TableHead className="hidden sm:table-cell">
                {t("type")}
              </TableHead>
              <TableHead className="hidden sm:table-cell">
                {t("currency")}
              </TableHead>
              <TableHead className="hidden sm:table-cell">
                {t("institution")}
              </TableHead>
              <TableHead className="text-right">{t("balance")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((a) => (
              <TableRow key={a.id} className={a.isActive ? "" : "opacity-50"}>
                <TableCell>{a.name}</TableCell>
                <TableCell className="hidden sm:table-cell">
                  {t(`types.${a.type}`)}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {a.currency}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {a.institution}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  {a.balance === null
                    ? "—"
                    : formatMoney(a.balance, a.currency, locale)}
                </TableCell>
                <TableCell className="space-x-2 text-right">
                  {a.balance !== null && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAdjusting(a)}
                    >
                      {t("adjust")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditing(a)}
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
                        const r = await deleteAccount(a.id);
                        notify(r.ok, t("deleted"), t("deleteFailed"));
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
      )}
      <Dialog
        open={adjusting !== null}
        onOpenChange={(o) => !o && setAdjusting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {adjusting && t("adjustTitle", { name: adjusting.name })}
            </DialogTitle>
          </DialogHeader>
          {adjusting && (
            <AdjustForm
              key={adjusting.id}
              row={adjusting}
              onDone={() => setAdjusting(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t("add") : t("edit")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <AccountForm
              key={editing === "new" ? "new" : editing.id}
              row={editing === "new" ? null : editing}
              currencies={currencies}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AccountForm({
  row,
  currencies,
  onDone,
}: {
  row: Row | null;
  currencies: string[];
  onDone: () => void;
}) {
  const t = useTranslations("Accounts");
  const form = useForm<AccountInput>({
    resolver: zodResolver(accountSchema),
    defaultValues: row
      ? { ...row, institution: row.institution ?? "" }
      : {
          name: "",
          type: "bank",
          currency: currencies.includes("ARS") ? "ARS" : currencies[0],
          institution: "",
          isActive: true,
        },
  });

  const submit = form.handleSubmit(async (values) => {
    const r = await saveAccount(row?.id ?? null, values);
    notify(r.ok, t("saved"), t("saveFailed"));
    if (r.ok) onDone();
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
      <label className="flex flex-col gap-1 text-sm">
        {t("type")}
        <NativeSelect size="sm" {...form.register("type")}>
          {ACCOUNT_TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`types.${x}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("currency")}
        <NativeSelect size="sm" {...form.register("currency")}>
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("institution")}
        <Input {...form.register("institution")} />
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

function AdjustForm({ row, onDone }: { row: Row; onDone: () => void }) {
  const t = useTranslations("Accounts");
  const locale = useLocale();
  const [actual, setActual] = useState("");
  const [pending, start] = useTransition();
  // The dialog can be closed while the request is out, and another opened. Only
  // the instance that sent it may close anything when the answer comes back.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const calculated = row.balance ?? "0";
  const diff = /^\d+(\.\d+)?$/.test(actual)
    ? adjustmentFor(calculated, actual)
    : null;
  const money = (v: Decimal.Value) => formatMoney(v, row.currency, locale);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!diff) return;
    start(async () => {
      const r = await adjustBalance({
        accountId: row.id,
        currency: row.currency,
        calculated,
        actual,
      });
      if (r.ok) {
        notify(true, t("adjustSaved"), t("adjustFailed"));
        if (alive.current) onDone();
        return;
      }
      notify(
        false,
        "",
        r.error === "stale"
          ? t("adjustStale")
          : r.error === "unchanged"
            ? t("adjustUnchanged")
            : t("adjustFailed"),
      );
      // The balance on this form is out of date: close it, so opening it
      // again (the page has been refreshed) shows the current one.
      if (r.error === "stale" && alive.current) onDone();
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("adjustHelp")}</p>
      <div className="flex justify-between text-sm">
        <span>{t("calculated")}</span>
        <span className="tabular-nums" data-testid="calculated">
          {money(calculated)}
        </span>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t("actual")}
        <AmountInput
          name="actual"
          value={actual}
          onValueChange={setActual}
          autoFocus
        />
      </label>
      <div className="flex justify-between text-sm">
        <span>{t("difference")}</span>
        <span className="tabular-nums" data-testid="difference">
          {diff ? money(diff) : "—"}
        </span>
      </div>
      <Button type="submit" disabled={!diff} loading={pending}>
        {t("adjustConfirm")}
      </Button>
    </form>
  );
}
