"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";

/**
 * `?new=…` is how the phone's quick-add button and the PWA shortcut ask a page
 * to open its add dialog (the value can say what to add, e.g. `deposit`).
 * Calls `open` when the flag turns on (state adjusted during render, so there
 * is no flash) and then drops it from the URL, so a refresh doesn't reopen the
 * dialog and a later tap can set it again.
 */
export function useOpenOnNewFlag(
  flag: string | undefined,
  open: (value: string) => void,
) {
  const router = useRouter();
  const pathname = usePathname();
  const [seen, setSeen] = useState<string | undefined>(undefined);
  if (flag !== seen) {
    setSeen(flag);
    if (flag) open(flag);
  }
  useEffect(() => {
    if (!flag) return;
    const q = new URLSearchParams(window.location.search);
    q.delete("new");
    const rest = q.toString();
    router.replace(`${pathname}${rest ? `?${rest}` : ""}`);
  }, [flag, pathname, router]);
}
