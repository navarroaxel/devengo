import { z } from "zod";

export const importRowSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.string().regex(/^-?\d+(\.\d+)?$/),
  description: z.string().max(200),
  categoryName: z.string().max(100).nullable(),
  accountName: z.string().max(100).nullable(),
  currency: z.string().max(10).nullable(),
});

export const importInputSchema = z.object({
  filename: z.string().max(255),
  defaultAccountId: z.string().uuid(),
  createMissingCategories: z.boolean(),
  rowsTotal: z.number().int().min(0),
  rows: z.array(importRowSchema).max(20000),
});
export type ImportInput = z.infer<typeof importInputSchema>;
