"use client";

import { ThemeProvider } from "next-themes";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { RegisterSw } from "@/components/register-sw";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ConfirmProvider>{children}</ConfirmProvider>
      <Toaster />
      <RegisterSw />
    </ThemeProvider>
  );
}
