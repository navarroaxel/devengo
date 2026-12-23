"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateStablecoinPeg } from "@/server/actions/settings";

export function StablecoinPegForm({ current }: { current: boolean }) {
  const t = useTranslations("Settings");
  const [value, setValue] = useState(current);
  const [pending, start] = useTransition();

  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-1"
        checked={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          setValue(next);
          start(async () => {
            await updateStablecoinPeg(next);
            toast.success(t("saved"));
          });
        }}
      />
      <span>
        {t("stablecoinPeg")}
        <span className="block text-muted-foreground">
          {t("stablecoinPegHelp")}
        </span>
      </span>
    </label>
  );
}
