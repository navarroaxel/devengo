import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("Common");
  return (
    <main className="mx-auto flex max-w-md flex-col items-start gap-3 p-8">
      <h1 className="text-3xl font-bold tracking-tight">
        {t("notFoundTitle")}
      </h1>
      <Link href="/dashboard" className="text-sm underline">
        {t("backHome")}
      </Link>
    </main>
  );
}
