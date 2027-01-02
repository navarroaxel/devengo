import { getLocale, getTranslations } from "next-intl/server";
import type { LoyaltyStatus } from "@/lib/nexo-loyalty";

/** The Nexo tier badge, small enough to sit next to a balance. */
export async function NexoLoyaltyIcon({
  status,
  size = 20,
}: {
  status: LoyaltyStatus;
  size?: number;
}) {
  const t = await getTranslations("Loyalty");
  const locale = await getLocale();
  const pct = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  }).format(status.sharePct.toNumber());
  const label = `${t("title")}: ${t(`tier.${status.tier}`)} (${pct}%)`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/loyalty/nexo-${status.tier}.svg`}
      alt={label}
      title={label}
      width={size}
      height={size}
      data-testid="nexo-loyalty-icon"
    />
  );
}
