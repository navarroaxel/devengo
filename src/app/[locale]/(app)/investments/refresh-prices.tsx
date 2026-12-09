"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { refreshMyPrices } from "@/server/actions/investments";

export function RefreshPrices() {
  const t = useTranslations("Investments");
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await refreshMyPrices();
          toast(
            r.ok
              ? t("refreshed", { count: r.fetched })
              : t("refreshPartial", { count: r.fetched }),
          );
        })
      }
    >
      {pending ? t("refreshing") : t("refreshPrices")}
    </Button>
  );
}
