"use client";

import { ThemeProvider } from "next-themes";
import { RegisterSw } from "@/components/register-sw";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      {children}
      <Toaster />
      <RegisterSw />
    </ThemeProvider>
  );
}
