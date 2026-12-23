"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";
import { flushQueue, readQueue } from "@/lib/offline-queue";
import { saveTransaction } from "@/server/actions/transactions";

/** Syncs expenses saved offline, on load and whenever the connection returns. */
export function SyncQueue() {
  const t = useTranslations("Offline");
  useEffect(() => {
    const run = async () => {
      if (!navigator.onLine || readQueue().length === 0) return;
      const r = await flushQueue((tx) => saveTransaction(null, tx));
      if (r.sent) toast.success(t("synced", { count: r.sent }));
      if (r.dropped) toast.warning(t("dropped", { count: r.dropped }));
    };
    run();
    window.addEventListener("online", run);
    return () => window.removeEventListener("online", run);
  }, [t]);
  return null;
}
