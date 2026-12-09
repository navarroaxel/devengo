"use client";

import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const t = useTranslations("Settings");
  const { theme, setTheme } = useTheme();
  return (
    <div className="flex gap-2">
      {(["light", "dark", "system"] as const).map((v) => (
        <Button
          key={v}
          size="sm"
          variant={theme === v ? "default" : "outline"}
          onClick={() => setTheme(v)}
        >
          {t(`theme_${v}`)}
        </Button>
      ))}
    </div>
  );
}
