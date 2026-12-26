"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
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
import { formatMoney } from "@/lib/money";
import {
  DATA912_KINDS,
  CRYPTO_PRESETS,
  DEFAULT_DIVISOR,
  INSTRUMENT_TYPES,
  type InstrumentType,
  type ProviderSymbols,
} from "@/lib/investments/types";
import {
  instrumentSchema,
  type InstrumentInput,
} from "@/lib/schemas/investment";
import { deleteInstrument, saveInstrument } from "@/server/actions/investments";
import { NativeSelect } from "@/components/ui/native-select";

interface Row {
  id: string;
  symbol: string;
  name: string;
  type: InstrumentType;
  currency: string;
  market: string;
  priceDivisor: number;
  providerSymbols: ProviderSymbols;
  lastPrice: { close: string; date: string } | null;
}

export function InstrumentsManager({
  instruments,
  currencies,
  locale,
}: {
  instruments: Row[];
  currencies: string[];
  locale: string;
}) {
  const t = useTranslations("Investments");
  const ask = useConfirm();
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <div>
        <Button onClick={() => setEditing("new")}>{t("addInstrument")}</Button>
      </div>
      {instruments.length === 0 && (
        <p className="text-muted-foreground">{t("noInstruments")}</p>
      )}
      <div className="flex flex-col gap-2">
        {instruments.map((i) => (
          <div
            key={i.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40"
          >
            <div>
              <div className="font-medium">
                {i.symbol}{" "}
                <span className="font-normal text-muted-foreground">
                  · {i.name}
                </span>
              </div>
              <div className="text-sm text-muted-foreground">
                {t(`type.${i.type}`)} · {i.market} · {i.currency}
                {i.priceDivisor !== 1 &&
                  ` · ${t("per", { n: i.priceDivisor })}`}
                {" · "}
                {i.lastPrice
                  ? `${formatMoney(i.lastPrice.close, i.currency, locale)} (${i.lastPrice.date})`
                  : t("noPrice")}
                {Object.keys(i.providerSymbols).length === 0 &&
                  ` · ${t("noProvider")}`}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(i)}>
                {t("edit")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={async () => {
                  if (
                    !(await ask({
                      title: t("confirmDeleteInstrument"),
                      confirmLabel: t("delete"),
                      destructive: true,
                    }))
                  )
                    return;
                  start(async () => {
                    const r = await deleteInstrument(i.id);
                    notify(r.ok, t("deleted"), t("deleteInstrumentFailed"));
                  });
                }}
              >
                {t("delete")}
              </Button>
            </div>
          </div>
        ))}
      </div>
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t("addInstrument") : t("edit")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <InstrumentForm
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

function InstrumentForm({
  row,
  currencies,
  onDone,
}: {
  row: Row | null;
  currencies: string[];
  onDone: () => void;
}) {
  const t = useTranslations("Investments");
  const form = useForm<InstrumentInput>({
    resolver: zodResolver(instrumentSchema),
    defaultValues: row
      ? {
          symbol: row.symbol,
          name: row.name,
          type: row.type,
          currency: row.currency,
          market: row.market,
          priceDivisor: row.priceDivisor,
          yahooSymbol: row.providerSymbols.yahoo ?? "",
          coingeckoId: row.providerSymbols.coingecko ?? "",
          data912Kind: row.providerSymbols.data912?.kind ?? "",
          data912Symbol: row.providerSymbols.data912?.symbol ?? "",
          fciName: row.providerSymbols.fci ?? "",
        }
      : {
          symbol: "",
          name: "",
          type: "stock",
          currency: "ARS",
          market: "BYMA",
          priceDivisor: 1,
          yahooSymbol: "",
          coingeckoId: "",
          data912Kind: "",
          data912Symbol: "",
          fciName: "",
        },
  });

  const type = useWatch({ control: form.control, name: "type" });
  const isCrypto = type === "crypto" || type === "stablecoin";

  // One-click setup for common coins: prices are quoted in USD via CoinGecko.
  const applyPreset = (symbol: string) => {
    const p = CRYPTO_PRESETS.find((x) => x.symbol === symbol);
    if (!p) return;
    form.setValue("symbol", p.symbol);
    form.setValue("name", p.name);
    form.setValue("type", p.type);
    form.setValue("currency", "USD");
    form.setValue("market", "CRYPTO");
    form.setValue("priceDivisor", 1);
    form.setValue("coingeckoId", p.coingecko);
  };

  const submit = form.handleSubmit(async (values) => {
    const r = await saveInstrument(row?.id ?? null, values);
    if (r.ok) {
      toast.success(t("saved"));
      onDone();
    } else {
      const e = (r as { error?: string }).error;
      toast.error(e === "duplicate" ? t("duplicateSymbol") : t("saveFailed"));
    }
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {!row && (
        <label className="flex flex-col gap-1 text-sm">
          {t("cryptoPreset")}
          <NativeSelect
            size="sm"
            defaultValue=""
            onChange={(e) => applyPreset(e.target.value)}
          >
            <option value="">—</option>
            {CRYPTO_PRESETS.map((p) => (
              <option key={p.symbol} value={p.symbol}>
                {p.symbol} · {p.name}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("symbol")}
          <Input
            {...form.register("symbol")}
            aria-invalid={!!form.formState.errors.symbol}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("name")}
          <Input
            {...form.register("name")}
            aria-invalid={!!form.formState.errors.name}
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("typeLabel")}
          <NativeSelect
            size="sm"
            {...form.register("type", {
              // Bonds, LECAPs and ONs are quoted per 100 nominal.
              onChange: (e) =>
                form.setValue(
                  "priceDivisor",
                  DEFAULT_DIVISOR[e.target.value as InstrumentType] ?? 1,
                ),
            })}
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
          <NativeSelect size="sm" {...form.register("currency")}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("market")}
          <Input {...form.register("market")} placeholder="BYMA / NASDAQ" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("priceDivisor")}
          <Input
            type="number"
            min={1}
            {...form.register("priceDivisor", { valueAsNumber: true })}
          />
        </label>
      </div>
      <fieldset className="flex flex-col gap-2 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40">
        <legend className="px-1 text-sm font-medium">{t("providers")}</legend>
        <label className="flex flex-col gap-1 text-sm">
          Yahoo
          <Input
            {...form.register("yahooSymbol")}
            placeholder="GGAL.BA / AAPL"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          CoinGecko {isCrypto ? "" : `(${t("cryptoOnly")})`}
          <Input
            {...form.register("coingeckoId")}
            placeholder="bitcoin / ethereum / tether"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm">
            data912
            <NativeSelect size="sm" {...form.register("data912Kind")}>
              <option value="">—</option>
              {DATA912_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </NativeSelect>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("symbol")} (data912)
            <Input {...form.register("data912Symbol")} placeholder="AL30" />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          {t("fciName")}
          <Input
            {...form.register("fciName")}
            placeholder="Cocos Ahorro Dólares - Clase A"
          />
        </label>
        <p className="text-xs text-muted-foreground">{t("providersHelp")}</p>
      </fieldset>
      <Button type="submit" loading={form.formState.isSubmitting}>
        {t("save")}
      </Button>
    </form>
  );
}
