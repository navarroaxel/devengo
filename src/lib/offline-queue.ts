import type { TransactionInput } from "@/lib/schemas/transaction";

const KEY = "devengo.offline-queue.v1";

export const readQueue = (): TransactionInput[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
};

const write = (q: TransactionInput[]) =>
  localStorage.setItem(KEY, JSON.stringify(q));

export const enqueue = (t: TransactionInput) => write([...readQueue(), t]);

/**
 * Sends queued items in order and stops at the first network failure.
 * Items the server rejects (`ok: false`) are dropped: retrying can't fix them.
 */
export async function flushQueue(
  send: (t: TransactionInput) => Promise<{ ok: boolean }>,
): Promise<{ sent: number; dropped: number; left: number }> {
  let q = readQueue();
  let sent = 0;
  let dropped = 0;
  while (q.length) {
    try {
      const r = await send(q[0]);
      if (r.ok) sent++;
      else dropped++;
    } catch {
      break; // still offline
    }
    q = q.slice(1);
    write(q);
  }
  return { sent, dropped, left: q.length };
}
