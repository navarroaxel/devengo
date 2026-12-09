import { getTranslations } from "next-intl/server";
import { requireSession } from "@/server/auth";
import { listCategories } from "@/server/services/reference";
import { CategoriesManager } from "./categories-manager";

export default async function CategoriesPage({
  params,
}: PageProps<"/[locale]/settings/categories">) {
  const { locale } = await params;
  const session = await requireSession(locale);
  const t = await getTranslations("Categories");
  const categories = await listCategories(session.user.id);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <CategoriesManager categories={categories} locale={locale} />
    </div>
  );
}
