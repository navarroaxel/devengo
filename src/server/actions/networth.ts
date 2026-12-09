"use server";

import { revalidatePath } from "next/cache";
import { businessToday } from "@/lib/dates";
import { requireSession } from "@/server/auth";
import { rebuildSnapshots } from "@/server/services/networth";

/** Recomputes the user's whole net worth history from their transactions. */
export async function rebuildMyHistory() {
  const session = await requireSession();
  const r = await rebuildSnapshots(session.user.id, businessToday());
  revalidatePath("/", "layout");
  return { ok: true as const, snapshots: r.snapshots };
}
