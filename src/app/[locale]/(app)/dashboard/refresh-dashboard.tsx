"use client";

import { RefreshCwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { BUSINESS_TZ } from "@/lib/dates";
import { isStale } from "@/lib/stale";

/**
 * Fetches the dashboard's data again without reloading the page: rates,
 * prices and balances update in place, and scroll position and open dialogs
 * stay as they are. The icon spins until the new data has arrived.
 *
 * Also refreshes on its own when the tab is looked at again after a while,
 * so a dashboard left open does not show an hour-old dollar. No timer: the
 * rates come from free third-party APIs, not worth polling on an idle tab.
 */
export function RefreshDashboard({
  updatedAt,
}: {
  /** When the server rendered what is on screen (epoch ms). */
  updatedAt: number;
}) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (isStale(updatedAt, Date.now())) start(() => router.refresh());
    };
    // Visibility covers switching tabs; focus covers coming back from
    // another window while the tab stayed visible.
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [updatedAt, router]);

  // A fixed timezone, so the server and the browser render the same text.
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BUSINESS_TZ,
  }).format(updatedAt);

  return (
    <>
      <span className="text-xs text-muted-foreground" aria-live="polite">
        {t("updatedAt", { time })}
      </span>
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
    </>
  );
}
