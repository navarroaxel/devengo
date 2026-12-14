"use client";

import { useLocale } from "next-intl";
import * as React from "react";
import { Input } from "@/components/ui/input";
import {
  caretAfter,
  formatPlain,
  resolveEdit,
  separatorsFor,
  splicePaste,
  toPlain,
} from "@/lib/amount-mask";

type Props = Omit<
  React.ComponentProps<typeof Input>,
  "value" | "defaultValue" | "onChange" | "type" | "inputMode"
> & {
  /** Plain value ("1234567.5"): makes the field controlled. */
  value?: string;
  /** Initial plain value of an uncontrolled field. */
  defaultValue?: string;
  /** Gets the plain value on every edit. */
  onValueChange?: (plain: string) => void;
};

/**
 * Money field with a thousands mask ("1.234.567,5"). It hands out the plain
 * value ("1234567.5"), so forms, schemas and actions keep working on what they
 * already accept. Controlled with `value`; otherwise it keeps its own state and
 * submits `name` through a hidden input, which makes it a drop-in inside plain
 * <form>s read with FormData.
 */
export function AmountInput({
  value,
  defaultValue = "",
  onValueChange,
  name,
  ref,
  onPaste,
  ...rest
}: Props) {
  const seps = separatorsFor(useLocale());
  const controlled = value !== undefined;
  const [inner, setInner] = React.useState(() =>
    toPlain(defaultValue.replace(",", "."), { group: ",", decimal: "." }),
  );
  const plain = controlled
    ? toPlain(value.replace(",", "."), { group: ",", decimal: "." })
    : inner;
  const shown = formatPlain(plain, seps);

  const el = React.useRef<HTMLInputElement | null>(null);
  const setRefs = (node: HTMLInputElement | null) => {
    el.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  const commit = (next: string) => {
    if (!controlled) setInner(next);
    onValueChange?.(next);
  };

  // A form reset puts the field back to its default, like a native input.
  React.useEffect(() => {
    const form = el.current?.form;
    if (!form || controlled) return;
    const reset = () =>
      setInner(
        toPlain(defaultValue.replace(",", "."), { group: ",", decimal: "." }),
      );
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [controlled, defaultValue]);

  /** Writes the new text and puts the caret after the same digits, as typing would. */
  const apply = (node: HTMLInputElement, nextPlain: string, sig: number) => {
    const text = formatPlain(nextPlain, seps);
    node.value = text;
    const caret = caretAfter(text, sig, seps);
    node.setSelectionRange(caret, caret);
    commit(nextPlain);
  };

  return (
    <>
      <Input
        {...rest}
        ref={setRefs}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={shown}
        onChange={(e) => {
          const node = e.currentTarget;
          const { plain: next, caret } = resolveEdit(
            plain,
            node.value,
            node.selectionStart ?? node.value.length,
            (e.nativeEvent as InputEvent).inputType,
            seps,
          );
          apply(node, next, caret);
        }}
        onPaste={(e) => {
          onPaste?.(e);
          if (e.defaultPrevented) return;
          const node = e.currentTarget;
          const from = node.selectionStart ?? node.value.length;
          const to = node.selectionEnd ?? from;
          const { plain: next, caret } = splicePaste(
            node.value,
            from,
            to,
            e.clipboardData.getData("text"),
            seps,
          );
          e.preventDefault();
          apply(node, next, caret);
        }}
      />
      {!controlled && name && <input type="hidden" name={name} value={plain} />}
    </>
  );
}
