"use server";

import { revalidatePath } from "next/cache";
import { importInputSchema } from "@/lib/schemas/import";
import { requireSession } from "@/server/auth";
import { runSheetImport, undoImportBatch } from "@/server/services/imports";

export async function commitSheetImport(input: unknown) {
  const session = await requireSession();
  const parsed = importInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" };
  const result = await runSheetImport(session.user.id, parsed.data);
  revalidatePath("/", "layout");
  return result;
}

/** Removes every transaction a batch created and marks it undone. */
export async function undoImport(batchId: string) {
  const session = await requireSession();
  const ok = await undoImportBatch(session.user.id, batchId);
  revalidatePath("/", "layout");
  return { ok };
}
