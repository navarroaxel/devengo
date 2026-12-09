import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireSession } from "@/server/auth";
import { listBills } from "@/server/services/bills";
import {
  listAccounts,
  listCategories,
  listCurrencies,
} from "@/server/services/reference";
import { BillsManager } from "./bills-manager";

export default async function ManageBillsPage({
  params,
}: PageProps<"/[locale]/bills/manage">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Bills");
  const [bills, accounts, categories, currencies] = await Promise.all([
    listBills(userId),
    listAccounts(userId),
    listCategories(userId),
    listCurrencies(),
  ]);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">
          {t("manageTitle")}
        </h1>
        <Link href="/bills" className="text-sm underline">
          {t("back")}
        </Link>
      </div>
      <BillsManager
        bills={bills.map((b) => ({
          id: b.id,
          name: b.name,
          categoryId: b.categoryId,
          accountId: b.accountId,
          currency: b.currency,
          expectedAmount: b.expectedAmount,
          recurrence: b.recurrence,
          startDate: b.startDate,
          intervalMonths: b.intervalMonths,
          rrule: b.rrule,
          remindDaysBefore: b.remindDaysBefore,
          isActive: b.isActive,
          notes: b.notes,
        }))}
        accounts={accounts
          .filter((a) => a.isActive)
          .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        categories={categories
          .filter((c) => c.kind === "expense")
          .map((c) => ({
            id: c.id,
            name: locale === "es" ? c.nameEs : c.nameEn,
          }))}
        currencies={currencies.map((c) => c.code)}
      />
    </div>
  );
}
