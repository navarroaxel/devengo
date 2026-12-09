import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireSession } from "@/server/auth";
import { listAccounts } from "@/server/services/reference";
import { listImportBatches } from "@/server/services/transactions";
import { ImportWizard } from "./import-wizard";

export default async function ImportPage({
  params,
}: PageProps<"/[locale]/settings/import">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession(locale);
  const t = await getTranslations("Import");
  const [accounts, batches] = await Promise.all([
    listAccounts(session.user.id),
    listImportBatches(session.user.id),
  ]);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <ImportWizard
        accounts={accounts
          .filter((a) => a.isActive)
          .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        batches={batches.map((b) => ({
          id: b.id,
          filename: b.filename,
          status: b.status,
          rowsImported: b.rowsImported,
          rowsSkipped: b.rowsSkipped,
          createdAt: b.createdAt.toISOString().slice(0, 16).replace("T", " "),
        }))}
      />
    </div>
  );
}
