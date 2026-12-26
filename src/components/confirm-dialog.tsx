"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { usePathname } from "@/i18n/navigation";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ConfirmOptions = {
  title: string;
  description?: string;
  /** Defaults to the shared "Confirm" label. */
  confirmLabel?: string;
  /** Red confirm button, for irreversible actions. */
  destructive?: boolean;
};

type Ask = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = React.createContext<Ask | null>(null);

/**
 * Replaces window.confirm: a native prompt cannot be styled or translated, and
 * it blocks automation. One dialog is mounted for the whole app; callers await
 * a boolean, so `if (!(await confirm(...))) return;` is the whole migration.
 */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Common");
  const pathname = usePathname();
  // The route is stored with the question: the provider outlives every page,
  // so without it an open question would survive Back/Forward and later run
  // the handler of a page the user already left.
  const [request, setRequest] = React.useState<{
    options: ConfirmOptions;
    path: string;
  } | null>(null);
  const resolver = React.useRef<((ok: boolean) => void) | null>(null);
  // Kept after closing so the dialog does not blank out during its exit
  // animation (title gone, red button turning grey).
  const [last, setLast] = React.useState<ConfirmOptions | null>(null);
  const options = request?.path === pathname ? request.options : null;
  const view = options ?? last;

  const settle = React.useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setRequest(null);
  }, []);

  // Route changed: answer "no" so the caller's promise does not hang. The
  // dialog itself is already hidden because the stored path no longer matches.
  React.useEffect(() => {
    return () => {
      resolver.current?.(false);
      resolver.current = null;
      setRequest(null);
    };
  }, [pathname]);

  // Back/Forward that only changes the query string keeps the same pathname.
  React.useEffect(() => {
    const cancel = () => settle(false);
    window.addEventListener("popstate", cancel);
    return () => window.removeEventListener("popstate", cancel);
  }, [settle]);

  const ask = React.useCallback<Ask>(
    (next) =>
      new Promise<boolean>((resolve) => {
        // A second request while one is open means the first was abandoned.
        resolver.current?.(false);
        resolver.current = resolve;
        setLast(next);
        setRequest({ options: next, path: pathname });
      }),
    [pathname],
  );

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <Dialog open={options !== null} onOpenChange={(o) => !o && settle(false)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{view?.title}</DialogTitle>
            {view?.description && (
              <DialogDescription>{view.description}</DialogDescription>
            )}
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => settle(false)}>
              {t("cancel")}
            </Button>
            <Button
              variant={view?.destructive ? "destructive" : "default"}
              onClick={() => settle(true)}
            >
              {view?.confirmLabel ?? t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Ask {
  const ask = React.useContext(ConfirmContext);
  if (!ask) throw new Error("useConfirm needs <ConfirmProvider>");
  return ask;
}
