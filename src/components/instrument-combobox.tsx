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
  inputRef,
  invalid,
  required,
  placeholder,
  emptyLabel,
}: {
  instruments: InstrumentOption[];
  value: string | null;
  onChange: (id: string | null) => void;
  onBlur?: () => void;
  /** Lets the form focus the field when validation fails. */
  inputRef?: React.Ref<HTMLInputElement>;
  invalid?: boolean;
  required?: boolean;
  placeholder: string;
  emptyLabel: string;
}) {
  const selected = instruments.find((i) => i.id === value) ?? null;
  return (
    <Combobox.Root
      items={instruments}
      value={selected}
      onValueChange={(i) => onChange(i?.id ?? null)}
      itemToStringLabel={(i) => i.symbol}
      isItemEqualToValue={(a, b) => a.id === b.id}
      filter={(i, query) => matchesInstrument(i, query)}
      autoHighlight
    >
      <Combobox.Input
        render={<Input />}
        ref={inputRef}
        aria-required={required}
        placeholder={placeholder}
        aria-invalid={invalid}
        autoComplete="off"
        onBlur={onBlur}
        // Typed text that isn't the picked instrument is a search in progress.
        // With no match highlighted, Enter would otherwise submit the form
        // with the previous pick. Picking a highlighted match still works.
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            e.currentTarget.value !== (selected?.symbol ?? "")
          )
            e.preventDefault();
        }}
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
