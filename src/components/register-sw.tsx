"use client";

import { useEffect } from "react";

export function RegisterSw() {
  useEffect(() => {
    // Dev builds change constantly; a stale worker only gets in the way.
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
