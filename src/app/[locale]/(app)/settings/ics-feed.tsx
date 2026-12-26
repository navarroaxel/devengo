"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rotateIcsToken } from "@/server/actions/bills";

export function IcsFeed({ token }: { token: string | null }) {
  const t = useTranslations("Settings");
  const ask = useConfirm();
  const [pending, start] = useTransition();
  const url = token ? `${window.location.origin}/api/calendar/${token}` : "";

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">{t("icsHelp")}</p>
      {token && (
        <div className="flex gap-2">
          <Input readOnly value={url} onFocus={(e) => e.target.select()} />
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(url);
              toast.success(t("copied"));
            }}
          >
            {t("copy")}
          </Button>
        </div>
      )}
      <div>
        <Button
          size="sm"
          variant="outline"
          loading={pending}
          onClick={async () => {
            if (
              token &&
              !(await ask({
                title: t("icsRotateConfirm"),
                confirmLabel: t("icsRotate"),
                destructive: true,
              }))
            )
              return;
            start(async () => {
              await rotateIcsToken();
            });
          }}
        >
          {token ? t("icsRotate") : t("icsCreate")}
        </Button>
      </div>
    </div>
  );
}
