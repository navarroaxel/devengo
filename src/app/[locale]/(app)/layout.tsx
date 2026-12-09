import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { SyncQueue } from "@/components/sync-queue";
import { AppShell } from "@/components/app-shell";
import { requireSession } from "@/server/auth";

async function AuthGate({
  locale,
  children,
}: {
  locale: string;
  children: React.ReactNode;
}) {
  await requireSession(locale);
  return children;
}

export default async function AppLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <AppShell>
      <Suspense>
        <AuthGate locale={locale}>
          <SyncQueue />
          {children}
        </AuthGate>
      </Suspense>
    </AppShell>
  );
}
