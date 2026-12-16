"use client";

import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};
const isApple = () => /Mac|iPhone|iPad/i.test(navigator.userAgent);

/**
 * "⌘K" on Apple devices, "Ctrl K" elsewhere. The server snapshot is the
 * non-Apple one, so hydration matches and Apple clients switch right after.
 */
export function useShortcutLabel(): string {
  const apple = useSyncExternalStore(noSubscription, isApple, () => false);
  return apple ? "⌘K" : "Ctrl K";
}
