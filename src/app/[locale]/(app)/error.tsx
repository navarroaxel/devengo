"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Common");
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border bg-card p-6"
    >
      <h2 className="text-xl font-semibold">{t("errorTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("errorBody")}</p>
      {error.digest && (
        <code className="text-xs text-muted-foreground">{error.digest}</code>
      )}
      <Button onClick={reset}>{t("retry")}</Button>
    </div>
  );
}
