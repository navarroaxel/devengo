"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function LoginForm() {
  const t = useTranslations("Login");
  const locale = useLocale();
  const error = useSearchParams().get("error");

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error === "email_not_allowed" || error === "unable_to_create_user"
            ? t("notAllowed")
            : t("genericError")}
        </p>
      )}
      <Button
        onClick={() =>
          authClient.signIn.social({
            provider: "google",
            callbackURL: `/${locale}/dashboard`,
            errorCallbackURL: `/${locale}/login`,
          })
        }
      >
        {t("google")}
      </Button>
    </div>
  );
}
