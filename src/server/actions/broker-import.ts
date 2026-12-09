"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/server/auth";
import { importBrokerRows } from "@/server/services/broker-import";

/**
 * Commits mapped broker rows. Instruments are matched by symbol; missing ones
 * are created (with the chosen defaults) or their rows skipped.
 */
export async function commitBrokerImport(input: unknown) {
  const session = await requireSession();
  const result = await importBrokerRows(session.user.id, input);
  revalidatePath("/", "layout");
  return result;
}
