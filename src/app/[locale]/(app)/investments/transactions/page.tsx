import { getTranslations, setRequestLocale } from "next-intl/server";
import { InvestmentsNav } from "@/components/investments-nav";
import { Button } from "@/components/ui/button";
import { uuidParam } from "@/lib/query-params";
import { TXN_TYPES, type TxnType } from "@/lib/investments/types";
import { requireSession } from "@/server/auth";
import {
  listInstruments,
  listInvestmentTxns,
} from "@/server/services/investments";
import { listAccounts } from "@/server/services/reference";
import { InstrumentFilter } from "./instrument-filter";
import { InvestmentTxnsClient } from "./txns-client";
import { NativeSelect } from "@/components/ui/native-select";

export default async function InvestmentTxnsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/investments/transactions">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Investments");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const accountId = uuidParam(one(sp.accountId));
  const instrumentId = uuidParam(one(sp.instrumentId));
  const type = TXN_TYPES.includes(one(sp.type) as TxnType)
    ? (one(sp.type) as TxnType)
    : undefined;

  const [accounts, instruments, rows] = await Promise.all([
    listAccounts(session.user.id),
    listInstruments(session.user.id),
    listInvestmentTxns(session.user.id, { accountId, instrumentId, type }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <InvestmentsNav active="transactions" />

      <form
        // Remount when the URL filters change: a select keeps its old choice.
        key={[accountId, type].join("|")}
        method="get"
        className="grid grid-cols-2 gap-2 md:grid-cols-4"
      >
        <NativeSelect
          size="sm"
          name="accountId"
          defaultValue={accountId ?? ""}
          aria-label={t("account")}
        >
          <option value="">{t("allAccounts")}</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </NativeSelect>
        <InstrumentFilter
          // The URL is the source of truth: a new filter resets the field.
          key={instrumentId ?? ""}
          instruments={instruments.map((i) => ({
            id: i.id,
            symbol: i.symbol,
            name: i.name,
            currency: i.currency,
          }))}
          defaultValue={instrumentId ?? null}
          label={t("instrument")}
          placeholder={t("allInstruments")}
          emptyLabel={t("noInstrumentMatch")}
        />
        <NativeSelect
          size="sm"
          name="type"
          defaultValue={type ?? ""}
          aria-label={t("typeLabel")}
        >
          <option value="">{t("allTypes")}</option>
          {TXN_TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`txn.${x}`)}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit">{t("filter")}</Button>
      </form>

      <InvestmentTxnsClient
        newFlag={one(sp.new)}
        defaultAccountId={accountId}
        locale={locale}
        rows={rows}
        accounts={accounts
          .filter((a) => a.isActive)
          .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        instruments={instruments.map((i) => ({
          id: i.id,
          symbol: i.symbol,
          name: i.name,
          currency: i.currency,
          priceDivisor: i.priceDivisor,
        }))}
      />
    </div>
  );
}
