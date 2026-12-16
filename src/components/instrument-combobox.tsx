"use client";

import { Combobox } from "@base-ui/react/combobox";
import { CheckIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  matchesInstrument,
  type InstrumentOption,
} from "@/lib/investments/instrument-search";

/**
 * Instrument picker that filters as you type, by symbol or name. A portfolio
 * has hundreds of instruments, too many to scroll in a plain select.
 * Clearing the text clears the value.
 */
export function InstrumentCombobox({
  instruments,
  value,
  onChange,
  onBlur,
  invalid,
  placeholder,
  emptyLabel,
}: {
  instruments: InstrumentOption[];
  value: string | null;
  onChange: (id: string | null) => void;
  onBlur?: () => void;
  invalid?: boolean;
  placeholder: string;
  emptyLabel: string;
}) {
  return (
    <Combobox.Root
      items={instruments}
      value={instruments.find((i) => i.id === value) ?? null}
      onValueChange={(i) => onChange(i?.id ?? null)}
      itemToStringLabel={(i) => i.symbol}
      isItemEqualToValue={(a, b) => a.id === b.id}
      filter={(i, query) => matchesInstrument(i, query)}
      autoHighlight
    >
      <Combobox.Input
        render={<Input />}
        placeholder={placeholder}
        aria-invalid={invalid}
        autoComplete="off"
        onBlur={onBlur}
        // Typing replaces the current pick instead of appending to it.
        onFocus={(e) => e.currentTarget.select()}
      />
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50">
          <Combobox.Popup className="max-h-[min(var(--available-height),18rem)] w-(--anchor-width) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty className="px-1.5 py-2 text-sm text-muted-foreground empty:p-0">
              {emptyLabel}
            </Combobox.Empty>
            <Combobox.List>
              {(i: InstrumentOption) => (
                <Combobox.Item
                  key={i.id}
                  value={i}
                  className="flex cursor-default items-center gap-2 rounded-md px-1.5 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <span className="shrink-0 font-medium">{i.symbol}</span>
                  {i.name !== i.symbol && (
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {i.name}
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {i.currency}
                  </span>
                  <Combobox.ItemIndicator className="shrink-0">
                    <CheckIcon className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
