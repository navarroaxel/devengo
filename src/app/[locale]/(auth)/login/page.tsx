import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { useTranslations } from "next-intl";
import { use } from "react";
import { LoginForm } from "./login-form";

export default function LoginPage({ params }: PageProps<"/[locale]/login">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("Login");
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-8">
      <span className="text-lg font-bold tracking-tight text-primary">
        Devengo
      </span>
      <h1 className="text-3xl font-semibold">{t("title")}</h1>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
