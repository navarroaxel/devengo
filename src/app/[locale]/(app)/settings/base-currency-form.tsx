"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { BASE_CURRENCIES, type BaseCurrency } from "@/lib/schemas/settings";
import { updateBaseCurrency } from "@/server/actions/settings";

export function BaseCurrencyForm({ current }: { current: string }) {
  const t = useTranslations("Settings");
  const [pending, start] = useTransition();

  return (
    <div className="flex gap-2">
      {BASE_CURRENCIES.map((c: BaseCurrency) => (
        <Button
          key={c}
          size="sm"
          disabled={pending}
          variant={c === current ? "default" : "outline"}
          onClick={() =>
            start(async () => {
              const res = await updateBaseCurrency(c);
              notify(res.ok, t("saved"), t("error"));
            })
          }
        >
          {c}
        </Button>
      ))}
    </div>
  );
}
