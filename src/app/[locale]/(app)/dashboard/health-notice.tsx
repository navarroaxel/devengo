import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ledgerHealth } from "@/server/services/integrity";

/** One line, only when the recent movements look wrong; nothing at all otherwise. */
export async function HealthNotice({
  userId,
  today,
}: {
  userId: string;
  today: string;
}) {
  const { findings } = await ledgerHealth(userId, today);
  if (findings.length === 0) return null;
  const t = await getTranslations("Health");
  return (
    <p
      data-testid="health-notice"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
    >
      <span>{t("notice", { count: findings.length })}</span>
      <Link href="/settings/health" className="font-medium underline">
        {t("review")}
      </Link>
    </p>
  );
}
