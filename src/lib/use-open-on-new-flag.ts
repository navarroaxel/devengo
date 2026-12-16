"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";

/**
 * `?new=1` is how the phone's quick-add button and the PWA shortcut ask a page
 * to open its add dialog. Calls `open` when the flag turns on (state adjusted
 * during render, so there is no flash) and then drops it from the URL, so a
 * refresh doesn't reopen the dialog and a later tap can set it again.
 */
export function useOpenOnNewFlag(
  flag: boolean,
  path: string,
  open: () => void,
) {
  const router = useRouter();
  const [seen, setSeen] = useState(false);
  if (flag !== seen) {
    setSeen(flag);
    if (flag) open();
  }
  useEffect(() => {
    if (!flag) return;
    const q = new URLSearchParams(window.location.search);
    q.delete("new");
    const rest = q.toString();
    router.replace(`${path}${rest ? `?${rest}` : ""}`);
  }, [flag, path, router]);
}
