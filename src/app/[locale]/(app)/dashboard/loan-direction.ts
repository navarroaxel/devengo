import { ArrowDownLeft, ArrowUpRight, type LucideIcon } from "lucide-react";
import type { LoanDirection } from "@/lib/loans";

export const DIRECTIONS: LoanDirection[] = ["borrowed", "lent"];

// Money leaving (I owe) or coming back to me (owed to me): red and green, like
// the negative and positive figures elsewhere, so the type is easy to tell.
// Labels keep the normal text colour: red or green text on a tint does not
// reach 4.5:1 contrast, so the colour lives in the icon, border and fill.
export const DIRECTION_STYLE: Record<
  LoanDirection,
  { Icon: LucideIcon; icon: string; selected: string }
> = {
  borrowed: {
    Icon: ArrowUpRight,
    icon: "text-destructive",
    selected: "peer-checked:border-destructive peer-checked:bg-destructive/15",
  },
  lent: {
    Icon: ArrowDownLeft,
    icon: "text-emerald-600",
    selected: "peer-checked:border-emerald-600 peer-checked:bg-emerald-600/15",
  },
};
