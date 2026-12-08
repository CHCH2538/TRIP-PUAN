import { LogOut } from "lucide-react";
import { Pill, type PillProps } from "@/components/tp/pill";
import { format } from "@/strings/format";
import type { Strings } from "@/strings";
import { useText } from "@/strings/text";
import { leftMember as thLeftMember } from "@/strings/th/left-member";

/**
 * "ออกจากทริปแล้ว" (SUC-26), on every row that names a Left member: the Members list, pickers,
 * Balance rows and Collection rows. An outline pill with the door icon: a state in words, never
 * colour alone, and never the dashed "owes" or the tomato alert look (leaving is not a problem).
 */
export function LeftPill(props: Omit<PillProps, "variant" | "icon" | "children">) {
  const t = useText("leftMember", thLeftMember);
  return (
    <Pill icon={LogOut} {...props}>
      {t.pill}
    </Pill>
  );
}

/**
 * A Left member who still owes on a Collection: pay the Money holder directly, who records it. Null
 * without a Money holder name, so "{name}" never shows.
 */
export function leftPayNote(moneyHolderName: string, t: Strings["leftMember"]): string | null {
  const name = moneyHolderName.trim();
  return name ? format(t.payNote, { name }) : null;
}

/** Left members' names in one line ("บอม, นุ่น"), for the picker and new Collection notes. */
export function joinNames(names: string[], t: Strings["leftMember"]): string {
  return names.join(t.nameJoin);
}
