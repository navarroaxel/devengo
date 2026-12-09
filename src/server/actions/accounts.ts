"use server";

import { revalidatePath } from "next/cache";
import { accountSchema } from "@/lib/schemas/account";
import { requireSession } from "@/server/auth";
import { deleteAccountRow, saveAccountRow } from "@/server/services/accounts";

export async function saveAccount(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  try {
    await saveAccountRow(session.user.id, id, {
      ...parsed.data,
      institution: parsed.data.institution || null,
    });
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Accounts are deactivated rather than deleted once transactions exist (Phase 3). */
export async function deleteAccount(id: string) {
  const session = await requireSession();
  try {
    await deleteAccountRow(session.user.id, id);
  } catch {
    return { ok: false as const };
  }
  revalidatePath("/", "layout");
  return { ok: true as const };
}
