import { toast } from "sonner";

export type ToastKind = "success" | "warning" | "error";

/**
 * Toast for the result of an action: green when it worked, red when it did
 * not. A plain `toast()` looks the same for both, so a failure is easy to miss.
 */
export const notify = (ok: boolean, success: string, failure: string) =>
  ok ? toast.success(success) : toast.error(failure);

/** Shows `text` in the colour of `kind`. */
export const showToast = (kind: ToastKind, text: string) => toast[kind](text);

/**
 * A run that did not fully work is amber if it got somewhere (`done` is how
 * many things it completed) and red only if it got nowhere.
 */
const failureKind = (done: number | undefined): ToastKind =>
  (done ?? 0) > 0 ? "warning" : "error";

/** Price refresh: some sources failed. Amber if some prices still came in. */
export const refreshKind = (r: { ok: boolean; fetched: number }): ToastKind =>
  r.ok ? "success" : failureKind(r.fetched);

/** Interest accrual: amber if some payouts were added despite failures. */
export const accrueKind = (r: { ok: boolean; payouts: number }): ToastKind =>
  r.ok ? "success" : failureKind(r.payouts);

/**
 * Import: `leftOut` counts rows that were not sent or not matched, which make
 * even a finished import amber. A failure after earlier chunks were saved
 * (`imported > 0`) is amber too.
 */
export const importKind = (
  r: { ok: boolean; imported?: number },
  leftOut: number,
): ToastKind =>
  r.ok ? (leftOut > 0 ? "warning" : "success") : failureKind(r.imported);
