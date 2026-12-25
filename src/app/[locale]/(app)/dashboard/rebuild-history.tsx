"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { rebuildMyHistory } from "@/server/actions/networth";

export function RebuildHistory() {
  const t = useTranslations("Dashboard");
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      loading={pending}
      onClick={() =>
        start(async () => {
          const r = await rebuildMyHistory();
          toast.success(t("rebuilt", { count: r.snapshots }));
        })
      }
    >
      {pending ? t("rebuilding") : t("rebuild")}
    </Button>
  );
}
