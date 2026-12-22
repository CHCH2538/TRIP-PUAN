import type { SideExpenseView } from "@/server/data/side-expenses";
import type { SideExpenseRowData } from "./_components/types";

/** The list path of a Trip's Side expenses. */
export const sideExpensesPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/side-expenses`;

/** One Side expense as a list row (the list screen and the Trip home), linking to `href`. */
export function sideExpenseRowData(view: SideExpenseView, href: string): SideExpenseRowData {
  return {
    sideExpenseId: view.sideExpenseId,
    title: view.title,
    satang: view.satang,
    spentOn: view.spentOn,
    category: view.category,
    paidBy: view.paidBy,
    shareCount: view.shareCount,
    forViewer: view.forViewer,
    isEdited: view.isEdited,
    ...(view.isTreat && { isTreat: true }),
    ...(view.isForPayerOnly && { isForPayerOnly: true }),
    ...(view.hidden && { hidden: view.hidden }),
    href,
  };
}
