import { z } from "zod";
import { MIN_SEARCH_LENGTH } from "@/lib/search";

export const searchQuerySchema = z
  .string()
  .trim()
  .min(MIN_SEARCH_LENGTH)
  .max(100);
