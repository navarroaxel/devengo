"use server";

import { searchQuerySchema } from "@/lib/schemas/search";
import { requireSession } from "@/server/auth";
import { searchAll, type SearchResults } from "@/server/services/search";

const EMPTY: SearchResults = { transactions: [], bills: [], instruments: [] };

export async function search(input: unknown): Promise<SearchResults> {
  const session = await requireSession();
  const parsed = searchQuerySchema.safeParse(input);
  if (!parsed.success) return EMPTY;
  return searchAll(session.user.id, parsed.data);
}
