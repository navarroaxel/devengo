"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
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
import {
  ACCOUNT_TYPES,
  accountSchema,
  type AccountInput,
} from "@/lib/schemas/account";
import { deleteAccount, saveAccount } from "@/server/actions/accounts";
import { NativeSelect } from "@/components/ui/native-select";

interface Row extends Omit<AccountInput, "institution"> {
  id: string;
  institution: string | null;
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
  const [editing, setEditing] = useState<Row | "new" | null>(null);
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
              <TableHead>{t("type")}</TableHead>
              <TableHead>{t("currency")}</TableHead>
              <TableHead>{t("institution")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((a) => (
              <TableRow key={a.id} className={a.isActive ? "" : "opacity-50"}>
                <TableCell>{a.name}</TableCell>
                <TableCell>{t(`types.${a.type}`)}</TableCell>
                <TableCell>{a.currency}</TableCell>
                <TableCell>{a.institution}</TableCell>
                <TableCell className="space-x-2 text-right">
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
