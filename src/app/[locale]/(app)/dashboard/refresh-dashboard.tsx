"use client";

import { RefreshCwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { BUSINESS_TZ } from "@/lib/dates";
import { age } from "@/lib/relative-time";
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
  // Only the label depends on it: the minutes it shows move on their own, with
  // no request. It starts at the render time, which is what the server used.
  const [now, setNow] = useState(updatedAt);
  // Set the moment a refresh starts, before `pending` shows it: coming back
  // from another window fires visibilitychange and focus almost together, and
  // both would see the data as old and fetch it twice.
  const busy = useRef(false);
  useEffect(() => {
    if (!pending) busy.current = false;
  }, [pending]);

  const refresh = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    start(() => router.refresh());
  }, [router]);

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (isStale(updatedAt, Date.now())) refresh();
    };
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    // Visibility covers switching tabs; focus covers coming back from
    // another window while the tab stayed visible.
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [updatedAt, refresh]);

  // The exact time, for the tooltip, in a fixed timezone so the server and
  // the browser render the same text.
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BUSINESS_TZ,
  }).format(updatedAt);
  const ago = age(now - updatedAt);
  const when = ago
    ? new Intl.RelativeTimeFormat(locale, { numeric: "always" }).format(
        -ago.value,
        ago.unit,
      )
    : t("updatedNow");

  return (
    <>
      {/* Not a live region: it changes every minute, which a screen reader
          should not announce each time. */}
      <span className="text-xs text-muted-foreground" title={time}>
        {t("updatedAt", { when })}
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
        onClick={refresh}
      >
        <RefreshCwIcon className={pending ? "animate-spin" : undefined} />
      </Button>
    </>
  );
}
