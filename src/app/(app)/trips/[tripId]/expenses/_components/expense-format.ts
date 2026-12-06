// Shared, pure helpers for the expense screens (no "use client": the form and the detail both use them).
import { BedDouble, CupSoda, Shapes, Tag, Ticket, TrainFront, Utensils, type LucideIcon } from "lucide-react";
import { formatBaht, type Satang } from "@/domain/money";
import { shareRange, type Share } from "@/domain/split";
import { format } from "@/strings/format";
import { getStrings } from "@/strings/thai";
import type { Strings } from "@/strings";
import type { DefaultCategoryKey, ExpenseCategory, ExpenseMember } from "./types";

const CATEGORY_ICONS: Record<DefaultCategoryKey, LucideIcon> = {
  food: Utensils,
  drinks: CupSoda,
  stay: BedDouble,
  transport: TrainFront,
  activities: Ticket,
  other: Shapes,
};

/** The six defaults have their own icon; a category the Trip creator added gets a tag. */
export function categoryIcon(category: Pick<ExpenseCategory, "defaultKey">): LucideIcon {
  return category.defaultKey ? CATEGORY_ICONS[category.defaultKey] : Tag;
}

// SUC-30: `t` is the viewer's catalogue (useStrings() or getRequestStrings()). The Thai default stays
// only until the Advance and approvals screens (SUC-22) pass theirs.

/** "นุ่น" or "นุ่น (ฉัน)". */
export function memberLabel(member: ExpenseMember, t: Strings["expenses"] = getStrings().expenses): string {
  return member.isViewer ? format(t.viewer, { name: member.displayName }) : member.displayName;
}

/** "฿990", or "฿14.85–฿14.86" when the leftover satang make the shares 1 satang apart. */
export function perPersonText(shares: readonly Share[]): string {
  const { min, max } = shareRange(shares);
  return min === max ? formatBaht(min) : `${formatBaht(min)}–${formatBaht(max)}`;
}

/** "หาร 6 คน · คนละ ฿990" or "หาร 4 คน · คนละ ฿14.85–฿14.86". */
export function splitLine(shares: readonly Share[], expenses: Strings["expenses"] = getStrings().expenses): string {
  const t = expenses.split;
  const { min, max } = shareRange(shares);
  return min === max
    ? format(t.even, { count: shares.length, amount: formatBaht(min) })
    : format(t.uneven, { count: shares.length, min: formatBaht(min), max: formatBaht(max) });
}

/** The baht text for a Satang amount, as a person would type it: 150000 → "1,500", 1485 → "14.85". */
export function bahtText(satang: Satang): string {
  return formatBaht(satang).replace("฿", "");
}

/** Category names match after trim and NFC, ignoring case (the server's rule for duplicates). */
export function categoryKey(name: string): string {
  return name.normalize("NFC").trim().toLocaleLowerCase();
}
