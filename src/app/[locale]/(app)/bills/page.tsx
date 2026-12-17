import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { addDays } from "@/lib/bills/recurrence";
import { businessToday, isMonth, monthRange } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { generateForUser, listOccurrences } from "@/server/services/bills";
import { listAccounts } from "@/server/services/reference";
import { CalendarView } from "./calendar-view";
import { OccurrenceList, type Group } from "./occurrence-list";

export default async function BillsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/bills">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const userId = session.user.id;
  const t = await getTranslations("Bills");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const view = one(sp.view) === "calendar" ? "calendar" : "list";
  const today = businessToday();

  // Cheap and idempotent: keeps the 90-day window filled even if cron hasn't run.
  await generateForUser(userId, today);

  const accounts = (await listAccounts(userId))
    .filter((a) => a.isActive)
    .map((a) => ({ id: a.id, name: a.name, currency: a.currency }));

  const tabClass = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm ${active ? "bg-accent font-medium" : "text-muted-foreground"}`;

  let body;
  if (view === "calendar") {
    const m = one(sp.month);
    const month = isMonth(m) ? m : today.slice(0, 7);
    const { from, to } = monthRange(month);
    const occurrences = await listOccurrences(userId, from, to);
    body = (
      <CalendarView
        month={month}
        today={today}
        occurrences={occurrences}
        accounts={accounts}
      />
    );
  } else {
    const rows = await listOccurrences(
      userId,
      addDays(today, -30),
      addDays(today, 90),
    );
    const group = (r: (typeof rows)[number]): Group => {
      if (r.status === "paid" || r.status === "skipped") return "done";
      if (r.dueDate < today) return "overdue";
      if (r.dueDate <= addDays(today, 7)) return "week";
      if (r.dueDate <= addDays(today, 30)) return "month";
      return "later";
    };
    body = (
      <OccurrenceList
        accounts={accounts}
        items={rows
          .filter(
            (r) => group(r) !== "done" || r.dueDate >= addDays(today, -30),
          )
          .map((r) => ({ ...r, group: group(r) }))}
        locale={locale}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <div className="flex gap-4">
          <Link href="/bills/installments" className="text-sm underline">
            {t("installments")}
          </Link>
          <Link href="/bills/manage" className="text-sm underline">
            {t("manage")}
          </Link>
        </div>
      </div>
      <div className="flex gap-1">
        <Link href="/bills" className={tabClass(view === "list")}>
          {t("listView")}
        </Link>
        <Link
          href="/bills?view=calendar"
          className={tabClass(view === "calendar")}
        >
          {t("calendarView")}
        </Link>
      </div>
      {body}
    </div>
  );
}
