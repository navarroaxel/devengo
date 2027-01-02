"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck, CirclePause } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { accrueKind, notify, showToast } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AssetLogo } from "@/components/asset-logo";
import { PlatformLogo } from "@/components/platform-logo";
import { periodInterest } from "@/lib/earn";
import { earnDepositSchema, type EarnDepositInput } from "@/lib/schemas/earn";
import {
  accrueMyEarn,
  deleteEarnDeposit,
  saveEarnDeposit,
  setEarnActive,
} from "@/server/actions/earn";
import { NativeSelect } from "@/components/ui/native-select";

interface Row {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  instrumentId: string;
  symbol: string;
  principal: string;
  ratePct: string;
  everyDays: number;
  compound: boolean;
  nextPayoutDate: string;
  endDate: string | null;
  autoAccrue: boolean;
  isActive: boolean;
}

const trim = (v: string) =>
  v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;

export function EarnManager({
  rows,
  accounts,
  instruments,
  today,
  locale,
  defaultAccountId,
}: {
  rows: Row[];
  accounts: { id: string; name: string }[];
  instruments: { id: string; symbol: string }[];
  today: string;
  locale: string;
  /** Account a new deposit starts with (the platform being filtered on). */
  defaultAccountId?: string;
}) {
  const t = useTranslations("Earn");
  const ask = useConfirm();
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [pending, start] = useTransition();
  const num = (v: string, max = 8) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: max }).format(
      Number(v),
    );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => setEditing("new")}
          disabled={!accounts.length || !instruments.length}
        >
          {t("add")}
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await accrueMyEarn();
              showToast(
                accrueKind(r),
                r.ok ? t("accrued", { count: r.payouts }) : t("accrueFailed"),
              );
            })
          }
        >
          {t("accrueNow")}
        </Button>
      </div>
      {(!accounts.length || !instruments.length) && (
        <p className="text-sm text-muted-foreground">{t("needSetup")}</p>
      )}
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((r) => {
            const est = periodInterest(r.principal, {
              principal: r.principal,
              ratePct: r.ratePct,
              everyDays: r.everyDays,
              compound: r.compound,
            });
            return (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"
              >
                <div className="flex items-center gap-3">
                  <span className={r.isActive ? "" : "opacity-60"}>
                    <PlatformLogo accountName={r.accountName} />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="font-medium">{r.name}</div>
                      {/* A label and an icon, not only a dimmed logo: not everyone tells the difference.
                          A fixed term that ran out (the accrual switches it off) is "ended", not paused:
                          its end date is behind us and nothing is left to pay. Both dates can be edited,
                          so a future end date never counts (a paused one with odd dates is still paused). */}
                      {!r.isActive &&
                        (r.endDate &&
                        r.endDate < today &&
                        r.nextPayoutDate > r.endDate ? (
                          <span className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                            <CircleCheck className="size-3" aria-hidden />
                            {t("ended")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                            <CirclePause className="size-3" aria-hidden />
                            {t("paused")}
                          </span>
                        ))}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1 align-middle">
                        <AssetLogo symbol={r.symbol} size={16} />
                        {num(r.principal)} {r.symbol}
                      </span>{" "}
                      · {num(r.ratePct, 4)}% ·{" "}
                      {r.everyDays === 1
                        ? t("daily")
                        : t("everyDays", { n: r.everyDays })}
                      {r.compound && ` · ${t("compounding")}`}
                      {r.endDate &&
                        ` · ${t("until", { date: r.endDate })}`} ·{" "}
                      {r.accountName}
                    </div>
                    <div className="text-sm">
                      {t("next")}: {r.nextPayoutDate} · ≈ {num(est.toFixed())}{" "}
                      {r.symbol}
                      {r.nextPayoutDate <= today &&
                        r.isActive &&
                        r.autoAccrue &&
                        ` · ${t("due")}`}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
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
                    onClick={() =>
                      start(
                        async () =>
                          void (await setEarnActive(r.id, !r.isActive)),
                      )
                    }
                  >
                    {r.isActive ? t("pause") : t("resume")}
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
                        const res = await deleteEarnDeposit(r.id);
                        notify(res.ok, t("deleted"), t("saveFailed"));
                      });
                    }}
                  >
                    {t("delete")}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t("add") : t("edit")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <EarnForm
              key={editing === "new" ? "new" : editing.id}
              row={editing === "new" ? null : editing}
              accounts={accounts}
              defaultAccountId={defaultAccountId}
              instruments={instruments}
              today={today}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function EarnForm({
  row,
  accounts,
  defaultAccountId,
  instruments,
  today,
  onDone,
}: {
  row: Row | null;
  accounts: { id: string; name: string }[];
  defaultAccountId?: string;
  instruments: { id: string; symbol: string }[];
  today: string;
  onDone: () => void;
}) {
  const t = useTranslations("Earn");
  const form = useForm<EarnDepositInput>({
    resolver: zodResolver(earnDepositSchema),
    defaultValues: row
      ? {
          name: row.name,
          accountId: row.accountId,
          instrumentId: row.instrumentId,
          principal: trim(row.principal),
          ratePct: trim(row.ratePct),
          everyDays: row.everyDays,
          compound: row.compound,
          nextPayoutDate: row.nextPayoutDate,
          endDate: row.endDate ?? "",
          autoAccrue: row.autoAccrue,
        }
      : {
          name: "",
          accountId:
            accounts.find((a) => a.id === defaultAccountId)?.id ??
            accounts[0]?.id ??
            "",
          instrumentId: instruments[0]?.id ?? "",
          principal: "",
          ratePct: "",
          everyDays: 30,
          compound: false,
          nextPayoutDate: today,
          endDate: "",
          autoAccrue: true,
        },
  });
  const errs = form.formState.errors;
  const submit = form.handleSubmit(async (values) => {
    const r = await saveEarnDeposit(row?.id ?? null, values);
    notify(r.ok, t("saved"), t("saveFailed"));
    if (r.ok) onDone();
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {t("name")}
        <Input
          {...form.register("name")}
          placeholder="USDT 5%"
          aria-invalid={!!errs.name}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("account")}
          <NativeSelect size="sm" {...form.register("accountId")}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("asset")}
          <NativeSelect size="sm" {...form.register("instrumentId")}>
            {instruments.map((i) => (
              <option key={i.id} value={i.id}>
                {i.symbol}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("principal")}
          <Input
            {...form.register("principal")}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!errs.principal}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("rate")}
          <Input
            {...form.register("ratePct")}
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!errs.ratePct}
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("everyDaysLabel")}
          <Input
            type="number"
            min={1}
            max={365}
            {...form.register("everyDays", { valueAsNumber: true })}
            aria-invalid={!!errs.everyDays}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("nextPayout")}
          <Input
            type="date"
            {...form.register("nextPayoutDate")}
            aria-invalid={!!errs.nextPayoutDate}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t("endDate")}
        <Input type="date" {...form.register("endDate")} />
        <span className="text-muted-foreground">{t("endDateHelp")}</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          {...form.register("compound")}
        />
        <span>
          {t("compound")}
          <span className="block text-muted-foreground">
            {t("compoundHelp")}
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          {...form.register("autoAccrue")}
        />
        <span>
          {t("auto")}
          <span className="block text-muted-foreground">{t("autoHelp")}</span>
        </span>
      </label>
      <Button type="submit" loading={form.formState.isSubmitting}>
        {t("save")}
      </Button>
    </form>
  );
}
