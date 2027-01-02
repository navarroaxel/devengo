import { getTranslations, setRequestLocale } from "next-intl/server";
import { CryptoNav } from "@/components/crypto-nav";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { dateParam, uuidParam } from "@/lib/query-params";
import { TXN_TYPES, type TxnType } from "@/lib/investments/types";
import { requireSession } from "@/server/auth";
import {
  listInstruments,
  listInvestmentTxns,
} from "@/server/services/investments";
import { listAccounts } from "@/server/services/reference";
import { InstrumentFilter } from "../../investments/transactions/instrument-filter";
import { InvestmentTxnsClient } from "../../investments/transactions/txns-client";

const CRYPTO_TYPES = ["crypto", "stablecoin"] as const;

export default async function CryptoTxnsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/crypto/transactions">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Investments");
  const tc = await getTranslations("Crypto");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const accountId = uuidParam(one(sp.accountId));
  const instrumentId = uuidParam(one(sp.instrumentId));
  const type = TXN_TYPES.includes(one(sp.type) as TxnType)
    ? (one(sp.type) as TxnType)
    : undefined;
  const from = dateParam(one(sp.from));
  const to = dateParam(one(sp.to));
  const filtered = Boolean(accountId || instrumentId || type || from || to);

  const [accounts, instruments, rows] = await Promise.all([
    listAccounts(userId),
    listInstruments(userId),
    listInvestmentTxns(userId, {
      accountId,
      instrumentId,
      type,
      from,
      to,
      instrumentTypes: [...CRYPTO_TYPES],
    }),
  ]);
  const coins = instruments.filter((i) =>
    (CRYPTO_TYPES as readonly string[]).includes(i.type),
  );

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">
        {tc("transactionsTitle")}
      </h1>
      <CryptoNav active="transactions" />

      <form
        // The URL is the source of truth: Clear or a new link remounts the
        // form, because a select keeps its old choice when defaultValue changes.
        key={[from, to, accountId, type].join("|")}
        method="get"
        className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-6"
      >
        <Input
          type="date"
          name="from"
          defaultValue={from ?? ""}
          aria-label={tc("from")}
        />
        <Input
          type="date"
          name="to"
          defaultValue={to ?? ""}
          aria-label={tc("to")}
        />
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
          instruments={coins.map((i) => ({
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
        <div className="flex gap-2">
          <Button type="submit" className="flex-1">
            {t("filter")}
          </Button>
          {filtered && (
            <Link
              href="/crypto/transactions"
              className="flex items-center text-sm underline"
            >
              {tc("clearFilters")}
            </Link>
          )}
        </div>
      </form>

      <InvestmentTxnsClient
        newFlag={one(sp.new)}
        defaultAccountId={accountId}
        locale={locale}
        rows={rows}
        accounts={accounts
          .filter((a) => a.isActive)
          .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        instruments={coins.map((i) => ({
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
