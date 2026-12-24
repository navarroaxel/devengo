"use client";

import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";

/**
 * Fetches the dashboard's data again without reloading the page: rates,
 * prices and balances update in place, and scroll position and open dialogs
 * stay as they are. The icon spins until the new data has arrived.
 */
export function RefreshDashboard() {
  const t = useTranslations("Dashboard");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="icon"
      variant="outline"
      aria-label={t("refresh")}
      title={t("refresh")}
      aria-busy={pending || undefined}
      // Not `loading`: that swaps in a spinner next to the icon; here the
      // icon itself turns.
      disabled={pending}
      className="disabled:opacity-100"
      onClick={() => start(() => router.refresh())}
    >
      <RefreshCwIcon className={pending ? "animate-spin" : undefined} />
    </Button>
  );
}
