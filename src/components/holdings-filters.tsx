"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { usePathname, useRouter } from "@/i18n/navigation";

export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

const parse = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);

/** Button + modal to filter holdings by platform (several at once), asset type and rent type (`?accounts=`, `?types=`, `?rents=`). */
export function HoldingsFilters({
  types,
  rents,
  accounts,
}: {
  types: FilterOption[];
  rents: FilterOption[];
  accounts: FilterOption[];
}) {
  const t = useTranslations("Investments");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [selTypes, setSelTypes] = useState<string[]>([]);
  const [selRents, setSelRents] = useState<string[]>([]);
  const [selAccounts, setSelAccounts] = useState<string[]>([]);

  const activeCount =
    parse(params.get("types")).length +
    parse(params.get("rents")).length +
    parse(params.get("accounts")).length;

  // Start from what the URL says every time the modal opens.
  const onOpenChange = (next: boolean) => {
    if (next) {
      setSelTypes(parse(params.get("types")));
      setSelRents(parse(params.get("rents")));
      setSelAccounts(parse(params.get("accounts")));
    }
    setOpen(next);
  };

  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  const apply = (
    nextTypes: string[],
    nextRents: string[],
    nextAccounts: string[],
  ) => {
    const q = new URLSearchParams(params.toString());
    for (const [key, list] of [
      ["types", nextTypes],
      ["rents", nextRents],
      ["accounts", nextAccounts],
    ] as const) {
      if (list.length) q.set(key, list.join(","));
      else q.delete(key);
    }
    const qs = q.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
    setOpen(false);
  };

  const group = (
    title: string,
    options: FilterOption[],
    selected: string[],
    set: (v: string[]) => void,
  ) => (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <label
              key={o.value}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={() => set(toggle(selected, o.value))}
              />
              {o.label}
              <span className={on ? "opacity-80" : "text-muted-foreground"}>
                {o.count}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={<Button variant="outline" size="default" className="gap-2" />}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        {t("filters")}
        {activeCount > 0 && (
          <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
            {activeCount}
          </span>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("filters")}</DialogTitle>
          <DialogDescription>{t("filtersHelp")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-5">
          {accounts.length > 1 &&
            group(t("filterAccount"), accounts, selAccounts, setSelAccounts)}
          {group(t("filterAssetType"), types, selTypes, setSelTypes)}
          {group(t("filterRentType"), rents, selRents, setSelRents)}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => apply([], [], [])}
            disabled={
              !selTypes.length &&
              !selRents.length &&
              !selAccounts.length &&
              !activeCount
            }
          >
            {t("clearFilters")}
          </Button>
          <Button onClick={() => apply(selTypes, selRents, selAccounts)}>
            {t("applyFilters")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
