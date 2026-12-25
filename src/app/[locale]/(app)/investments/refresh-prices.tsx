"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { refreshKind, showToast } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { refreshMyPrices } from "@/server/actions/investments";

export function RefreshPrices() {
  const t = useTranslations("Investments");
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      loading={pending}
      onClick={() =>
        start(async () => {
          const r = await refreshMyPrices();
          showToast(
            refreshKind(r),
            t(r.ok ? "refreshed" : "refreshPartial", { count: r.fetched }),
          );
        })
      }
    >
      {pending ? t("refreshing") : t("refreshPrices")}
    </Button>
  );
}
