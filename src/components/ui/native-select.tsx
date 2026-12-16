import * as React from "react";
import { cn } from "cn";

// A styled native <select>: on phones the OS picker is faster and more
// accessible than a custom dropdown. `ref` is a plain prop in React 19, so
// react-hook-form's `register()` spreads straight onto it.
function NativeSelect({
  className,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"select">, "size"> & {
  /** `sm` is for filter bars; `default` keeps 16px text so iOS doesn't zoom. */
  size?: "default" | "sm";
}) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "w-full rounded-lg border border-input bg-background px-3 transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_option]:bg-background",
        size === "sm" ? "h-9 text-sm" : "h-10 text-base",
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
