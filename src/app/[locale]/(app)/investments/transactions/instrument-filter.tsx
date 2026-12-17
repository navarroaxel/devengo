"use client";

import { useState } from "react";
import { InstrumentCombobox } from "@/components/instrument-combobox";
import type { InstrumentOption } from "@/lib/investments/instrument-search";

/**
 * Instrument field of the transactions filter: the same search box as the
 * transaction form, feeding the GET form through a hidden input. Empty means
 * every instrument.
 */
export function InstrumentFilter({
  instruments,
  defaultValue,
  label,
  placeholder,
  emptyLabel,
}: {
  instruments: InstrumentOption[];
  defaultValue: string | null;
  label: string;
  placeholder: string;
  emptyLabel: string;
}) {
  const [id, setId] = useState(defaultValue);
  return (
    <>
      <InstrumentCombobox
        instruments={instruments}
        value={id}
        onChange={setId}
        label={label}
        // As tall as the selects next to it.
        inputClassName="h-9"
        placeholder={placeholder}
        emptyLabel={emptyLabel}
      />
      <input type="hidden" name="instrumentId" value={id ?? ""} />
    </>
  );
}
