// The two marks that set a Side expense apart from the Pool wallet's money (no "use client").
// Pool money draws solid tiles: a sun square for money out, an ink disc for money in (RowIcon).
// A Side expense is the outline instead, in the third shape: a quarter circle. Status never rests
// on this shape alone: the row's words ("จ่ายโดย…", "ไม่ผ่านกองกลาง") say it too.
import { HandCoins } from "lucide-react";
import { Icon } from "@/components/tp/icon";
import { cn } from "@/lib/utils";
import { useText } from "@/strings/text";
import { sideExpenses as thSideExpenses } from "@/strings/th/side-expenses";

/** The lead tile of a Side expense row: an ink-outlined quarter circle, the icon tucked into its square corner. */
export function SideTile({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-11 shrink-0 items-end justify-start rounded-tr-full border-2 border-ink pb-1.5 pl-1.5 text-ink",
        className,
      )}
    >
      <Icon icon={HandCoins} size={20} />
    </span>
  );
}

/**
 * "จ่ายแยก ไม่ผ่านกองกลาง": an outlined block (a Banner is a solid fill, for status) with a sun quarter
 * circle cut by its corner. Says, before anything else, that the Pool wallet is not touched.
 */
export function SideNote({ className, compact }: { className?: string; compact?: boolean }) {
  const t = useText("sideExpenses", thSideExpenses).note;
  return (
    <div className={cn("relative overflow-hidden border-l-4 border-ink py-3 pr-14 pl-4", className)}>
      <span aria-hidden="true" className="absolute top-0 right-0 size-11 rounded-bl-full bg-sun" />
      <p className="m-0 text-[15px] leading-[1.35] font-bold">{t.title}</p>
      {compact ? null : <p className="m-0 mt-0.5 text-[14px] leading-[1.45] font-medium text-ink-muted">{t.body}</p>}
    </div>
  );
}
