import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const positiveAmount = z
  .string()
  .trim()
  .regex(/^\d+([.,]\d{1,8})?$/)
  .refine((v) => Number(v.replace(",", ".")) > 0);

export const transactionSchema = z.object({
  date: isoDate,
  accountId: z.string().uuid(),
  categoryId: z.string().uuid().nullable(),
  type: z.enum(["expense", "income"]),
  amount: positiveAmount, // always positive; `type` decides the sign
  description: z.string().trim().max(200),
});
export type TransactionInput = z.infer<typeof transactionSchema>;

export const transferSchema = z
  .object({
    date: isoDate,
    fromAccountId: z.string().uuid(),
    toAccountId: z.string().uuid(),
    amountOut: positiveAmount,
    amountIn: positiveAmount,
    description: z.string().trim().max(200),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, {
    path: ["toAccountId"],
  });
export type TransferInput = z.infer<typeof transferSchema>;

export const transferNoteSchema = z.object({
  id: z.string().uuid(),
  description: z.string().trim().max(200),
});

export const filtersSchema = z.object({
  from: isoDate.optional().catch(undefined),
  to: isoDate.optional().catch(undefined),
  accountId: z.string().uuid().optional().catch(undefined),
  categoryId: z.string().uuid().optional().catch(undefined),
  currency: z.string().max(10).optional().catch(undefined),
  // As long as a description (200): the palette links to a transaction by it,
  // and a longer limit here would silently drop the filter.
  q: z.string().max(200).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});
export type Filters = z.infer<typeof filtersSchema>;
