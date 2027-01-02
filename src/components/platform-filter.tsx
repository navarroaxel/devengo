"use client";

import { Select } from "@base-ui/react/select";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { PlatformLogo } from "@/components/platform-logo";
import { usePathname, useRouter } from "@/i18n/navigation";

export interface PlatformOption {
  id: string;
  name: string;
  count: number;
}

const ALL = "all";

/**
 * Picks the exchange or broker whose holdings to show (`?accounts=<id>`).
 * One choice on purpose: the common case is working inside one platform.
 * A link with several ids still filters; it reads "N platforms" here and
 * choosing anything replaces it.
 */
export function PlatformFilter({ options }: { options: PlatformOption[] }) {
  const t = useTranslations("Investments");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected = (params.get("accounts") ?? "")
    .split(",")
    .filter((id) => options.some((o) => o.id === id));
  const current = selected.length === 1 ? selected[0] : ALL;

  const choose = (id: string) => {
    const q = new URLSearchParams(params.toString());
    if (id === ALL) q.delete("accounts");
    else q.set("accounts", id);
    const qs = q.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  };

  const one = options.find((o) => o.id === current);
  return (
    <Select.Root
      value={current}
      onValueChange={(v) => choose(String(v))}
      modal={false}
    >
      <Select.Trigger
        aria-label={t("filterAccount")}
        className="inline-flex h-9 min-w-44 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      >
        {one && <PlatformLogo accountName={one.name} size={18} />}
        <span className="flex-1 truncate text-left">
          {one
            ? one.name
            : selected.length > 1
              ? t("platformsCount", { count: selected.length })
              : t("allPlatforms")}
        </span>
        <ChevronDownIcon className="size-4 text-muted-foreground" aria-hidden />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={4} className="isolate z-50">
          <Select.Popup className="max-h-[min(var(--available-height),20rem)] min-w-(--anchor-width) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <PlatformItem value={ALL} label={t("allPlatforms")} />
            {options.map((o) => (
              <PlatformItem
                key={o.id}
                value={o.id}
                label={o.name}
                count={o.count}
                logoName={o.name}
              />
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

function PlatformItem({
  value,
  label,
  count,
  logoName,
}: {
  value: string;
  label: string;
  count?: number;
  logoName?: string;
}) {
  return (
    <Select.Item
      value={value}
      className="flex cursor-default items-center gap-2 rounded-md px-1.5 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
    >
      <span className="inline-flex w-[18px] shrink-0">
        {logoName && <PlatformLogo accountName={logoName} size={18} />}
      </span>
      <Select.ItemText className="flex-1 truncate">{label}</Select.ItemText>
      {count !== undefined && (
        <span className="text-xs text-muted-foreground">{count}</span>
      )}
      <Select.ItemIndicator className="w-4">
        <CheckIcon className="size-4" aria-hidden />
      </Select.ItemIndicator>
    </Select.Item>
  );
}
