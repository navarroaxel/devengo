"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { reopenOccurrence, skipOccurrence } from "@/server/actions/bills";
import { EditDialog, type EditTarget } from "./edit-dialog";
import { PayDialog, type PayAccount, type PayTarget } from "./pay-dialog";

export type Group = "overdue" | "week" | "month" | "later" | "done";

export interface Item {
  id: string;
  dueDate: string;
  // Date the recurrence generated; null while the due date was never moved.
  scheduledDate: string | null;
  amount: string | null;
  status: "upcoming" | "due" | "paid" | "skipped";
  name: string;
  currency: string;
  expectedAmount: string | null;
  defaultAccountId: string | null;
  group: Group;
}

const ORDER: Group[] = ["overdue", "week", "month", "later", "done"];

export function OccurrenceList({
  items,
  accounts,
  locale,
}: {
  items: Item[];
  accounts: PayAccount[];
  locale: string;
}) {
  const t = useTranslations("Bills");
  const [target, setTarget] = useState<PayTarget | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [pending, start] = useTransition();

  const act = (fn: () => Promise<{ ok: boolean }>, ok: string) =>
    start(async () => {
      const r = await fn();
      notify(r.ok, ok, t("actionFailed"));
    });

  if (items.length === 0) {
    return <p className="text-muted-foreground">{t("empty")}</p>;
  }

  return (
    <>
      {ORDER.map((g) => {
        const rows = items.filter((i) => i.group === g);
        if (!rows.length) return null;
        return (
          <section key={g} className="flex flex-col gap-2">
            <h2
              className={`font-medium ${g === "overdue" ? "text-destructive" : ""}`}
            >
              {t(`group.${g}`)}
            </h2>
            {rows.map((i) => {
              const value = i.amount ?? i.expectedAmount;
              const finished = i.status === "paid" || i.status === "skipped";
              return (
                <div
                  key={i.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40 ${finished ? "opacity-60" : ""}`}
                >
                  <div>
                    <div className="font-medium">{i.name}</div>
                    <div className="text-sm text-muted-foreground">
                      {i.dueDate} ·{" "}
                      {value
                        ? formatMoney(value, i.currency, locale)
                        : t("amountVaries")}
                      {finished && ` · ${t(`status.${i.status}`)}`}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {finished ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() =>
                          act(() => reopenOccurrence(i.id), t("reopened"))
                        }
                      >
                        {t("undo")}
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" onClick={() => setTarget(i)}>
                          {t("pay")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditTarget(i)}
                        >
                          {t("edit")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pending}
                          onClick={() =>
                            act(() => skipOccurrence(i.id), t("skippedToast"))
                          }
                        >
                          {t("skip")}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
      <EditDialog
        target={editTarget}
        // A slow save must not close the editor of a different occurrence.
        onClose={(id) => setEditTarget((c) => (c?.id === id ? null : c))}
      />
      <PayDialog
        target={target}
        accounts={accounts}
        onClose={() => setTarget(null)}
      />
    </>
  );
}
