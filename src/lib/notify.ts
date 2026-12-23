import { toast } from "sonner";

/**
 * Toast for the result of an action: green when it worked, red when it did
 * not. A plain `toast()` looks the same for both, so a failure is easy to miss.
 */
export const notify = (ok: boolean, success: string, failure: string) =>
  ok ? toast.success(success) : toast.error(failure);
