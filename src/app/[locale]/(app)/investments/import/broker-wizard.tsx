"use client";

import Papa from "papaparse";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  guessBrokerMapping,
  mapBrokerRows,
  type BrokerMapping,
} from "@/lib/importers/broker";
import type { DateFormat } from "@/lib/importers/sheet";
import { INSTRUMENT_TYPES, type InstrumentType } from "@/lib/investments/types";
import type { NumberFormat } from "@/lib/money";
import { commitBrokerImport } from "@/server/actions/broker-import";
import { NativeSelect } from "@/components/ui/native-select";

const FIELDS = [
  ["date", true],
  ["type", true],
  ["symbol", false],
  ["quantity", false],
  ["price", false],
  ["fees", false],
  ["amount", false],
] as const;

export function BrokerImportWizard({
  accounts,
  currencies,
}: {
  accounts: { id: string; name: string; currency: string; type: string }[];
  currencies: string[];
}) {
  const t = useTranslations("Investments");
  const [filename, setFilename] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [cols, setCols] = useState<Record<string, string>>({});
  const [dateFormat, setDateFormat] = useState<DateFormat>("dmy");
  const [numberFormat, setNumberFormat] = useState<NumberFormat>("es");
  const [source, setSource] = useState<"bullmarket" | "xtb" | "other">(
    "bullmarket",
  );
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.type === "broker")?.id ?? accounts[0]?.id ?? "",
  );
  const [createMissing, setCreateMissing] = useState(true);
  const [defaultType, setDefaultType] = useState<InstrumentType>("stock");
  const [defaultCurrency, setDefaultCurrency] = useState("ARS");
  const [defaultMarket, setDefaultMarket] = useState("BYMA");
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
        setCols(guessBrokerMapping(h) as Record<string, string>);
      },
      error: () => toast.error(t("parseFailed")),
    });
  }

  const results = useMemo(() => {
    if (!cols.date || !cols.type) return [];
    const m: BrokerMapping = {
      date: cols.date,
      type: cols.type,
      symbol: cols.symbol,
      quantity: cols.quantity,
      price: cols.price,
      fees: cols.fees,
      amount: cols.amount,
      dateFormat,
      numberFormat,
    };
    return mapBrokerRows(rows, m);
  }, [rows, cols, dateFormat, numberFormat]);

  const valid = results.filter((r) => r.row);
  const invalid = results.filter((r) => !r.row);
  const unknownTypes = [
    ...new Set(
      invalid
        .filter((r) => r.errors.includes("unknownType"))
        .map((r) => r.rawType || "∅"),
    ),
  ];

  function commit() {
    start(async () => {
      const r = await commitBrokerImport({
        filename,
        source,
        accountId,
        createMissingInstruments: createMissing,
        defaultType,
        defaultCurrency,
        defaultMarket,
        rowsTotal: results.length,
        rows: valid.map((x) => x.row),
      });
      if (r.ok) {
        const text = t("importDone", {
          imported: r.imported,
          duplicates: r.duplicates,
          unmatched: r.unmatched,
          created: r.createdInstruments,
        });
        // Rows left out, for want of an instrument or because they could not
        // be read: done, but not completely.
        if (r.unmatched > 0 || invalid.length > 0) toast.warning(text);
        else toast.success(text);
        setRows([]);
        setHeaders([]);
      } else if ("imported" in r && (r.imported ?? 0) > 0) {
        // Earlier chunks were saved before a later one failed.
        toast.warning(t("importFailed"));
      } else {
        toast.error(t("importFailed"));
      }
    });
  }

  return (
    <>
      <Input
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
      />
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
              {t("importSource")}
              <NativeSelect
                size="sm"
                value={source}
                onChange={(e) => setSource(e.target.value as typeof source)}
              >
                <option value="bullmarket">Bull Market</option>
                <option value="xtb">XTB</option>
                <option value="other">{t("otherBroker")}</option>
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("account")} *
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
          </section>

          <fieldset className="grid gap-3 rounded-xl border p-4 sm:grid-cols-4">
            <legend className="px-1 text-sm font-medium">
              {t("newInstruments")}
            </legend>
            <label className="flex items-center gap-2 text-sm sm:col-span-4">
              <input
                type="checkbox"
                checked={createMissing}
                onChange={(e) => setCreateMissing(e.target.checked)}
              />
              {t("createMissing")}
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("typeLabel")}
              <NativeSelect
                size="sm"
                value={defaultType}
                onChange={(e) =>
                  setDefaultType(e.target.value as InstrumentType)
                }
              >
                {INSTRUMENT_TYPES.map((x) => (
                  <option key={x} value={x}>
                    {t(`type.${x}`)}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("currency")}
              <NativeSelect
                size="sm"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
              >
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("market")}
              <Input
                value={defaultMarket}
                onChange={(e) => setDefaultMarket(e.target.value)}
              />
            </label>
            <p className="text-xs text-muted-foreground sm:col-span-4">
              {t("newInstrumentsHelp")}
            </p>
          </fieldset>

          {results.length > 0 && (
            <section className="flex flex-col gap-3">
              <p className="text-sm">
                {t("importSummary", {
                  valid: valid.length,
                  invalid: invalid.length,
                })}
              </p>
              {unknownTypes.length > 0 && (
                <p className="text-sm text-amber-600">
                  {t("unknownTypes", {
                    types: unknownTypes.slice(0, 10).join(", "),
                  })}
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="py-1">#</th>
                      <th>{t("date")}</th>
                      <th>{t("typeLabel")}</th>
                      <th>{t("symbol")}</th>
                      <th className="text-right">{t("quantity")}</th>
                      <th className="text-right">{t("price")}</th>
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
                        <td>{r.row ? t(`txn.${r.row.type}`) : r.rawType}</td>
                        <td>{r.row?.symbol}</td>
                        <td className="text-right">
                          {r.row?.quantity ?? r.row?.amount}
                        </td>
                        <td className="text-right">{r.row?.price}</td>
                        <td className="text-destructive">
                          {r.errors
                            .map((e) => t(`importError.${e}`))
                            .join(", ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <Button
                  onClick={commit}
                  loading={pending}
                  disabled={valid.length === 0 || !accountId}
                >
                  {t("importCommit", { count: valid.length })}
                </Button>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
