"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveTransferNote } from "@/server/actions/transactions";

/** A transfer keeps its amounts and accounts; only the note can change. */
export function TransferNoteForm({
  id,
  description,
  onDone,
}: {
  id: string;
  description: string;
  onDone: () => void;
}) {
  const t = useTranslations("Transactions");
  const [value, setValue] = useState(description);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveTransferNote({ id, description: value });
          toast(r.ok ? t("saved") : t("saveFailed"));
          if (r.ok) onDone();
        });
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        {t("description")}
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={200}
          autoFocus
        />
      </label>
      <p className="text-sm text-muted-foreground">{t("transferEditHelp")}</p>
      <Button type="submit" size="lg" loading={pending}>
        {t("save")}
      </Button>
    </form>
  );
}
