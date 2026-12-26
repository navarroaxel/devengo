"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { useOpenOnNewFlag } from "@/lib/use-open-on-new-flag";
import { deleteTransaction } from "@/server/actions/transactions";
import { TransactionForm } from "./transaction-form";
import { TransferNoteForm } from "./transfer-note-form";
import { TransferForm } from "./transfer-form";

export interface AccountOpt {
  id: string;
  name: string;
  currency: string;
  isActive: boolean;
}
export interface CategoryOpt {
  id: string;
  name: string;
  kind: "expense" | "income";
}
export interface TxRow {
  id: string;
  date: string;
  accountId: string;
  accountName: string;
  categoryId: string | null;
  amount: string;
  currency: string;
  description: string;
  isTransfer: boolean;
  isAdjustment: boolean;
}

type Mode =
  | { kind: "add" }
  | { kind: "transfer" }
  | { kind: "edit"; row: TxRow }
  | { kind: "transferNote"; row: TxRow };

export function TransactionsClient({
  rows,
  accounts,
  categories,
  locale,
  autoOpenAdd,
}: {
  rows: TxRow[];
  accounts: AccountOpt[];
  categories: CategoryOpt[];
  locale: string;
  /** `?new=1`: the PWA shortcut and the phone's quick-add button land here. */
  autoOpenAdd: boolean;
}) {
  const t = useTranslations("Transactions");
  const ask = useConfirm();
  const [mode, setMode] = useState<Mode | null>(null);
  const [pending, start] = useTransition();
  useOpenOnNewFlag(autoOpenAdd ? "1" : undefined, () => {
    if (accounts.length > 0) setMode({ kind: "add" });
  });

  const catById = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <>
      <div className="flex gap-2">
        <Button
          onClick={() => setMode({ kind: "add" })}
          disabled={accounts.length === 0}
        >
          {t("add")}
        </Button>
        <Button
          variant="outline"
          onClick={() => setMode({ kind: "transfer" })}
          disabled={accounts.length < 2}
        >
          {t("transfer")}
        </Button>
      </div>
      {accounts.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("needAccount")}</p>
      )}

      {rows.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead>{t("description")}</TableHead>
                <TableHead>{t("category")}</TableHead>
                <TableHead>{t("account")}</TableHead>
                <TableHead className="text-right">{t("amount")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{r.date}</TableCell>
                  <TableCell>{r.description}</TableCell>
                  <TableCell>
                    {r.isAdjustment
                      ? t("adjustmentLabel")
                      : r.isTransfer
                        ? t("transferLabel")
                        : r.categoryId
                          ? catById.get(r.categoryId)
                          : "—"}
                  </TableCell>
                  <TableCell>{r.accountName}</TableCell>
                  <TableCell
                    className={`text-right whitespace-nowrap tabular-nums ${r.amount.startsWith("-") ? "" : "text-green-600 dark:text-green-400"}`}
                  >
                    {formatMoney(r.amount, r.currency, locale)}
                  </TableCell>
                  <TableCell className="space-x-2 text-right whitespace-nowrap">
                    {/* An adjustment is undone by deleting it: the form only
                        knows income and expenses. */}
                    {!r.isAdjustment && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setMode(
                            r.isTransfer
                              ? { kind: "transferNote", row: r }
                              : { kind: "edit", row: r },
                          )
                        }
                      >
                        {t("edit")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={async () => {
                        const ok = await ask({
                          title: r.isTransfer
                            ? t("confirmDeleteTransfer")
                            : t("confirmDelete"),
                          confirmLabel: t("delete"),
                          destructive: true,
                        });
                        if (!ok) return;
                        start(async () => {
                          const res = await deleteTransaction(r.id);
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

      <Dialog open={mode !== null} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {mode?.kind === "transfer"
                ? t("transfer")
                : mode?.kind === "transferNote"
                  ? t("editTransfer")
                  : mode?.kind === "edit"
                    ? t("edit")
                    : t("add")}
            </DialogTitle>
          </DialogHeader>
          {mode?.kind === "transfer" ? (
            <TransferForm
              accounts={accounts.filter((a) => a.isActive)}
              onDone={() => setMode(null)}
            />
          ) : mode?.kind === "transferNote" ? (
            <TransferNoteForm
              key={mode.row.id}
              id={mode.row.id}
              description={mode.row.description}
              // A slow save must not close an editor opened after this one:
              // each opening is its own mode object.
              onDone={() => setMode((m) => (m === mode ? null : m))}
            />
          ) : mode ? (
            <TransactionForm
              key={mode.kind === "edit" ? mode.row.id : "new"}
              row={mode.kind === "edit" ? mode.row : null}
              accounts={accounts}
              categories={categories}
              onDone={() => setMode(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
