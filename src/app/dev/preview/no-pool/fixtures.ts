// Sample data for the no-pool Trip screens (SUC-113). Example names only.
import type { ExpenseCategory, ExpenseMember } from "@/app/(app)/trips/[tripId]/side-expenses/_components/types";

export const NO_POOL = "/dev/preview/no-pool";

/** Trip order. นุ่น is the viewer. */
export const MEMBERS: ExpenseMember[] = [
  { memberId: "m1", displayName: "ต้น" },
  { memberId: "m2", displayName: "นุ่น", isViewer: true },
  { memberId: "m3", displayName: "กาย" },
  { memberId: "m4", displayName: "แพร" },
];

export const CATEGORIES: ExpenseCategory[] = [
  { categoryId: "food", name: "อาหาร", defaultKey: "food" },
  { categoryId: "drinks", name: "เครื่องดื่ม", defaultKey: "drinks" },
  { categoryId: "stay", name: "ที่พัก", defaultKey: "stay" },
  { categoryId: "transport", name: "เดินทาง", defaultKey: "transport" },
  { categoryId: "activities", name: "กิจกรรม", defaultKey: "activities" },
  { categoryId: "other", name: "อื่นๆ", defaultKey: "other" },
];
