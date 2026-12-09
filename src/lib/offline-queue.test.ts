import { beforeEach, describe, expect, it } from "vitest";
import { enqueue, flushQueue, readQueue } from "./offline-queue";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as Storage;
});

const tx = (n: number) => ({
  date: "2026-12-01",
  accountId: "a",
  categoryId: null,
  type: "expense" as const,
  amount: String(n),
  description: "",
});

describe("offline queue", () => {
  it("flushes in order, drops rejected items, keeps the rest on network failure", async () => {
    [1, 2, 3, 4].forEach((n) => enqueue(tx(n)));
    const seen: string[] = [];
    const r = await flushQueue(async (t) => {
      seen.push(t.amount);
      if (t.amount === "2") return { ok: false };
      if (t.amount === "4") throw new Error("offline");
      return { ok: true };
    });
    expect(seen).toEqual(["1", "2", "3", "4"]);
    expect(r).toEqual({ sent: 2, dropped: 1, left: 1 });
    expect(readQueue().map((t) => t.amount)).toEqual(["4"]);
  });
});
