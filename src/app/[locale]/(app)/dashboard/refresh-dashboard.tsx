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
 * so a dashboard left open does not show an hour-old dollar. No timer fetches:
 * the rates come from free third-party APIs, not worth polling on an idle tab.
 *
 * How old the data is, is measured with this browser's clock alone, from the
 * moment it arrived: the server's render time is only shown as the exact time.
 * Comparing the two clocks would make a browser a few minutes ahead refresh
 * on every return, and one an hour behind wait an hour. The count restarts
 * whenever new data arrives, with the button kept mounted so a keyboard
 * user does not lose focus on it.
 */
export function RefreshDashboard({
  updatedAt,
}: {
  /** When the server rendered what is on screen (epoch ms): for display. */
  updatedAt: number;
}) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  // When this data reached the browser, and the time now on the same clock.
  // The label's minutes move on by themselves, with no request.
  const [arrivedAt, setArrivedAt] = useState(() => Date.now());
  const [now, setNow] = useState(arrivedAt);
  // New data from the server: count its age again from now. The first run is
  // the initial render, whose count has just started.
  const seen = useRef(updatedAt);
  useEffect(() => {
    if (seen.current === updatedAt) return;
    seen.current = updatedAt;
    const at = Date.now();
    setArrivedAt(at);
    setNow(at);
  }, [updatedAt]);
  // Set the moment a refresh starts, before `pending` shows it: coming back
  // from another window fires visibilitychange and focus almost together, and
  // both would see the data as old and fetch it twice.
  const busy = useRef(false);
  // A disabled button loses focus. Give it back when the data has arrived,
  // but only if the button had it and focus has not gone anywhere else since:
  // an automatic refresh, or a user who moved on, are not interrupted.
  const button = useRef<HTMLButtonElement>(null);
  const hadFocus = useRef(false);
  useEffect(() => {
    if (pending) return;
    busy.current = false;
    const nowOn = document.activeElement;
    if (hadFocus.current && (!nowOn || nowOn === document.body))
      button.current?.focus();
    hadFocus.current = false;
  }, [pending]);

  const refresh = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    hadFocus.current = document.activeElement === button.current;
    start(() => router.refresh());
  }, [router]);

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (isStale(arrivedAt, Date.now())) refresh();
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
  }, [arrivedAt, refresh]);

  // The exact time, for the tooltip, in a fixed timezone so the server and
  // the browser render the same text.
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BUSINESS_TZ,
  }).format(updatedAt);
  const ago = age(now - arrivedAt);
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
        ref={button}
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
