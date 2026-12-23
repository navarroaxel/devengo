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
      loading={pending}
      onClick={() =>
        start(async () => {
          const r = await refreshMyPrices();
          // Some prices came in: a warning, not a failure.
          if (r.ok) toast.success(t("refreshed", { count: r.fetched }));
          else toast.warning(t("refreshPartial", { count: r.fetched }));
        })
      }
    >
      {pending ? t("refreshing") : t("refreshPrices")}
    </Button>
  );
}
