import { z } from "zod";

export const categorySchema = z.object({
  nameEn: z.string().trim().min(1).max(100),
  nameEs: z.string().trim().min(1).max(100),
  kind: z.enum(["expense", "income"]),
  parentId: z.string().uuid().nullable(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable(),
  isInvestment: z.boolean(),
});
export type CategoryInput = z.infer<typeof categorySchema>;
