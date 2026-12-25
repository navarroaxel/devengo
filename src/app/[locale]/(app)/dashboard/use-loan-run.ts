"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

type Result = { ok: boolean; error?: string };

/** Runs a loan action with a pending flag and a toast for the outcome. */
export function useLoanRun() {
  const t = useTranslations("Loans");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>, done?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(t("saved"));
        done?.();
      } else
        toast.error(
          t(r.error === "exceedsBalance" ? "exceedsBalance" : "error"),
        );
    });
  return { pending, run };
}
