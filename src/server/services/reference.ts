import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { category, currency, financeAccount } from "@/server/db/schema";

export const listCurrencies = () =>
  getDb().select().from(currency).orderBy(asc(currency.code));

export const listAccounts = (userId: string) =>
  getDb()
    .select()
    .from(financeAccount)
    .where(eq(financeAccount.userId, userId))
    .orderBy(asc(financeAccount.name));

export const listCategories = (userId: string) =>
  getDb()
    .select()
    .from(category)
    .where(eq(category.userId, userId))
    .orderBy(asc(category.kind), asc(category.nameEn));
