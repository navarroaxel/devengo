"use client";

import { useConfirm } from "@/components/confirm-dialog";
import Papa from "papaparse";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { importKind, notify, showToast } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  guessMapping,
  mapSheetRows,
  type AmountMode,
  type DateFormat,
  type SheetMapping,
} from "@/lib/importers/sheet";
import type { NumberFormat } from "@/lib/money";
import { commitSheetImport, undoImport } from "@/server/actions/imports";
import { NativeSelect } from "@/components/ui/native-select";

interface Batch {
  id: string;
  filename: string;
  status: "committed" | "undone" | "failed";
  rowsImported: number;
  rowsSkipped: number;
  createdAt: string;
}

const FIELDS = [
  ["date", true],
  ["amount", true],
  ["incomeAmount", false],
  ["description", false],
  ["category", false],
  ["account", false],
  ["currency", false],
] as const;

export function ImportWizard({
  accounts,
  batches,
}: {
  accounts: { id: string; name: string; currency: string }[];
  batches: Batch[];
}) {
  const t = useTranslations("Import");
  const ask = useConfirm();
  const [filename, setFilename] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [cols, setCols] = useState<Record<string, string>>({});
  const [dateFormat, setDateFormat] = useState<DateFormat>("dmy");
  const [numberFormat, setNumberFormat] = useState<NumberFormat>("es");
  const [amountMode, setAmountMode] = useState<AmountMode>("expenses_positive");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [createMissing, setCreateMissing] = useState(false);
  const [pending, start] = useTransition();

  function onFile(file: File) {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: (res) => {
        const h = res.meta.fields ?? [];
        setFilename(file.name);
        setHeaders(h);
        setRows(res.data);
        setCols(guessMapping(h) as Record<string, string>);
      },
      error: () => toast.error(t("parseFailed")),
    });
  }

  const results = useMemo(() => {
    if (!cols.date || !cols.amount) return [];
    const mapping: SheetMapping = {
      date: cols.date,
      amount: cols.amount,
      incomeAmount: cols.incomeAmount,
      description: cols.description,
      category: cols.category,
      account: cols.account,
      currency: cols.currency,
      dateFormat,
      numberFormat,
      amountMode,
    };
    return mapSheetRows(rows, mapping);
  }, [rows, cols, dateFormat, numberFormat, amountMode]);

  const valid = results.filter((r) => r.row);
  const invalid = results.filter((r) => !r.row);

  function commit() {
    start(async () => {
      const res = await commitSheetImport({
        filename,
        defaultAccountId: accountId,
        createMissingCategories: createMissing,
        rowsTotal: results.length,
        rows: valid.map((r) => r.row),
      });
      // Only the valid rows were sent: the invalid ones were left out.
      showToast(
        importKind(res, invalid.length),
        res.ok
          ? t("done", { imported: res.imported, skipped: res.skipped })
          : t("failed"),
      );
      if (res.ok) {
        setRows([]);
        setHeaders([]);
      }
    });
  }

  return (
    <>
      <section className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
        <Input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
      </section>

      {headers.length > 0 && (
        <>
          <section className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(([f, required]) => (
              <label key={f} className="flex flex-col gap-1 text-sm">
                {t(`field.${f}`)} {required && "*"}
                <NativeSelect
                  size="sm"
                  value={cols[f] ?? ""}
                  onChange={(e) => setCols({ ...cols, [f]: e.target.value })}
                >
                  <option value="">—</option>
                  {headers.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </NativeSelect>
              </label>
            ))}
            <label className="flex flex-col gap-1 text-sm">
              {t("dateFormat")}
              <NativeSelect
                size="sm"
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value as DateFormat)}
              >
                <option value="dmy">31/12/2025 (d/m/y)</option>
                <option value="mdy">12/31/2025 (m/d/y)</option>
                <option value="ymd">2025-12-31 (y-m-d)</option>
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("numberFormat")}
              <NativeSelect
                size="sm"
                value={numberFormat}
                onChange={(e) =>
                  setNumberFormat(e.target.value as NumberFormat)
                }
              >
                <option value="es">1.234,56</option>
                <option value="en">1,234.56</option>
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("amountMode")}
              <NativeSelect
                size="sm"
                value={amountMode}
                onChange={(e) => setAmountMode(e.target.value as AmountMode)}
              >
                <option value="expenses_positive">
                  {t("modeExpensesPositive")}
                </option>
                <option value="signed">{t("modeSigned")}</option>
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("defaultAccount")} *
              <NativeSelect
                size="sm"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={createMissing}
                onChange={(e) => setCreateMissing(e.target.checked)}
              />
              {t("createMissing")}
            </label>
          </section>

          {results.length > 0 && (
            <section className="flex flex-col gap-3">
              <p className="text-sm">
                {t("summary", { valid: valid.length, invalid: invalid.length })}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="py-1">#</th>
                      <th>{t("field.date")}</th>
                      <th>{t("field.amount")}</th>
                      <th>{t("field.description")}</th>
                      <th>{t("field.category")}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {results.slice(0, 30).map((r) => (
                      <tr
                        key={r.line}
                        className={`border-b ${r.errors.length ? "bg-destructive/10" : ""}`}
                      >
                        <td className="py-1">{r.line}</td>
                        <td>{r.row?.date}</td>
                        <td>{r.row?.amount}</td>
                        <td>{r.row?.description}</td>
                        <td>{r.row?.categoryName}</td>
                        <td className="text-destructive">
                          {r.errors.map((e) => t(`error.${e}`)).join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {invalid.length > 0 && (
                <p className="text-sm text-destructive">
                  {t("invalidLines", {
                    lines: invalid
                      .slice(0, 15)
                      .map((r) => r.line)
                      .join(", "),
                  })}
                </p>
              )}
              <div>
                <Button
                  onClick={commit}
                  loading={pending}
                  disabled={valid.length === 0 || !accountId}
                >
                  {t("commit", { count: valid.length })}
                </Button>
              </div>
            </section>
          )}
        </>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">{t("history")}</h2>
        {batches.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("noHistory")}</p>
        )}
        {batches.map((b) => (
          <div
            key={b.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm"
          >
            <span>
              {b.createdAt} · {b.filename} · {t(`status.${b.status}`)} ·{" "}
              {t("batchCounts", {
                imported: b.rowsImported,
                skipped: b.rowsSkipped,
              })}
            </span>
            {b.status !== "undone" && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={async () => {
                  if (
                    !(await ask({
                      title: t("confirmUndo"),
                      confirmLabel: t("undo"),
                      destructive: true,
                    }))
                  )
                    return;
                  start(async () => {
                    const r = await undoImport(b.id);
                    notify(r.ok, t("undone"), t("undoFailed"));
                  });
                }}
              >
                {t("undo")}
              </Button>
            )}
          </div>
        ))}
      </section>
    </>
  );
}
