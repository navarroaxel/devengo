import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { businessToday, monthRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { filtersSchema } from "@/lib/schemas/transaction";
import { requireSession } from "@/server/auth";
import { listAccounts, listCategories } from "@/server/services/reference";
import {
  listTransactions,
  totalsByCurrency,
} from "@/server/services/transactions";
import { TransactionsClient } from "./transactions-client";
import { NativeSelect } from "@/components/ui/native-select";

export default async function TransactionsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/transactions">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Transactions");
  const sp = await searchParams;

  const first = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const raw = Object.fromEntries(
    Object.entries(sp).map(([k, v]) => [k, first(v)]),
  );
  const filters = filtersSchema.parse(raw);
  // No date params at all -> current month. An explicitly emptied range = all time.
  if (!("from" in raw) && !("to" in raw)) {
    Object.assign(filters, monthRange(businessToday().slice(0, 7)));
  }

  const [accounts, categories, list, totals] = await Promise.all([
    listAccounts(userId),
    listCategories(userId),
    listTransactions(userId, filters),
    totalsByCurrency(userId, filters),
  ]);
  const currencies = [...new Set(accounts.map((a) => a.currency))].sort();
  const catName = (c: { nameEn: string; nameEs: string }) =>
    locale === "es" ? c.nameEs : c.nameEn;

  const page = filters.page ?? 1;
  const pageHref = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, page: p })) {
      if (v !== undefined) q.set(k, String(v));
    }
    return `/transactions?${q}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <div className="flex gap-3 text-sm underline">
          <Link href="/transactions/summary">{t("summaryLink")}</Link>
          <Link href="/settings/import">{t("importLink")}</Link>
        </div>
      </div>

      <form
        method="get"
        className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-7"
      >
        <Input
          type="date"
          name="from"
          defaultValue={filters.from ?? ""}
          aria-label={t("from")}
        />
        <Input
          type="date"
          name="to"
          defaultValue={filters.to ?? ""}
          aria-label={t("to")}
        />
        <NativeSelect
          size="sm"
          name="accountId"
          defaultValue={filters.accountId ?? ""}
          aria-label={t("account")}
        >
          <option value="">{t("allAccounts")}</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          size="sm"
          name="categoryId"
          defaultValue={filters.categoryId ?? ""}
          aria-label={t("category")}
        >
          <option value="">{t("allCategories")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {catName(c)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          size="sm"
          name="currency"
          defaultValue={filters.currency ?? ""}
          aria-label={t("currency")}
        >
          <option value="">{t("allCurrencies")}</option>
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
        <Input
          type="search"
          name="q"
          placeholder={t("search")}
          defaultValue={filters.q ?? ""}
        />
        <Button type="submit">{t("filter")}</Button>
      </form>

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {totals.length === 0 && (
          <span className="text-muted-foreground">{t("noTotals")}</span>
        )}
        {totals.map((x) => (
          <span key={x.currency}>
            <strong>{x.currency}</strong> {t("income")}{" "}
            {formatMoney(x.income, x.currency, locale)} · {t("expenses")}{" "}
            {formatMoney(x.expense, x.currency, locale)}
          </span>
        ))}
      </div>

      <TransactionsClient
        autoOpenAdd={first(sp.new) === "1"}
        rows={list.rows}
        accounts={accounts.map((a) => ({
          id: a.id,
          name: a.name,
          currency: a.currency,
          isActive: a.isActive,
        }))}
        categories={categories.map((c) => ({
          id: c.id,
          name: catName(c),
          kind: c.kind,
        }))}
        locale={locale}
      />

      <div className="flex justify-between text-sm">
        {page > 1 ? (
          <Link href={pageHref(page - 1)}>← {t("prev")}</Link>
        ) : (
          <span />
        )}
        {list.hasMore && <Link href={pageHref(page + 1)}>{t("next")} →</Link>}
      </div>
    </div>
  );
}
