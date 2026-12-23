"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateVariableIncomeTarget } from "@/server/actions/settings";

export function GoalForm({ current }: { current: number | null }) {
  const t = useTranslations("Distribution");
  const [value, setValue] = useState(current === null ? "" : String(current));
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const n = value.trim() === "" ? null : Number(value.replace(",", "."));
      if (n !== null && !(n >= 0 && n <= 100)) return;
      await updateVariableIncomeTarget(n);
      toast.success(t("goalSaved"));
    });

  return (
    <form
      className="flex items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor="goal">{t("goalLabel")}</label>
      <input
        id="goal"
        inputMode="decimal"
        autoComplete="off"
        className="w-16 rounded-md border bg-background px-2 py-1 text-right"
        value={value}
        disabled={pending}
        onChange={(e) => setValue(e.target.value)}
      />
      <span>%</span>
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border px-2 py-1 hover:bg-accent"
      >
        {t("save")}
      </button>
    </form>
  );
}
