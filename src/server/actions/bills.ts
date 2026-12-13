"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { isValidRrule } from "@/lib/bills/recurrence";
import { businessToday } from "@/lib/dates";
import {
  billSchema,
  payOccurrenceSchema,
  updateOccurrenceSchema,
} from "@/lib/schemas/bill";
import { requireSession } from "@/server/auth";
import {
  deleteBillRow,
  payOccurrenceRow,
  reopenOccurrenceRow,
  saveBillRow,
  skipOccurrenceRow,
  updateOccurrenceRow,
} from "@/server/services/bill-writes";
import { updateUserSettings } from "@/server/services/user-settings";

const refresh = () => revalidatePath("/", "layout");

export async function saveBill(id: string | null, input: unknown) {
  const session = await requireSession();
  const parsed = billSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const v = parsed.data;
  if (v.recurrence === "rrule" && !isValidRrule(v.rrule))
    return { ok: false as const, error: "rrule" };

  try {
    const r = await saveBillRow(session.user.id, id, v, businessToday());
    if (!r.ok) return { ok: false as const, error: r.error };
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function deleteBill(id: string) {
  const session = await requireSession();
  try {
    await deleteBillRow(session.user.id, id);
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

/** Pays an occurrence: creates the expense transaction and links it. */
export async function payOccurrence(input: unknown) {
  const session = await requireSession();
  const parsed = payOccurrenceSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  const r = await payOccurrenceRow(session.user.id, parsed.data);
  if (!r.ok) return { ok: false as const, error: r.error };
  refresh();
  return { ok: true as const };
}

/** Edits one occurrence's due date and amount without paying it. */
export async function updateOccurrence(input: unknown) {
  const session = await requireSession();
  const parsed = updateOccurrenceSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const };
  try {
    const r = await updateOccurrenceRow(
      session.user.id,
      parsed.data,
      businessToday(),
    );
    if (!r.ok) return { ok: false as const, error: r.error };
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

/** Undoes a payment (removes its transaction) or a skip. */
export async function reopenOccurrence(id: string) {
  const session = await requireSession();
  try {
    if (!(await reopenOccurrenceRow(session.user.id, id, businessToday())))
      return { ok: false as const };
  } catch {
    return { ok: false as const };
  }
  refresh();
  return { ok: true as const };
}

export async function skipOccurrence(id: string) {
  const session = await requireSession();
  const ok = await skipOccurrenceRow(session.user.id, id);
  refresh();
  return { ok };
}

/** Creates or rotates the secret ICS feed token. */
export async function rotateIcsToken() {
  const session = await requireSession();
  await updateUserSettings(session.user.id, {
    icsToken: randomBytes(24).toString("base64url"),
  });
  refresh();
  return { ok: true as const };
}
