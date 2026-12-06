import type { HomePhase } from "./types";

/** The button's id: focus comes back to it when the sheet closes. */
export const ADD_EXPENSE_OPENER_ID = "add-expense";

/** Which of the "เพิ่มรายจ่าย" sheet's options the viewer is offered. */
export type AddExpenseOptions = { pool: boolean; advance: boolean; side: boolean };

/**
 * SUC-102: the same rules the three target forms enforce on the server, read from the Trip home's own
 * view (no extra read). Every one needs a Trip that takes changes (not Closed, not archived) and a
 * Member who has not left (canRecordAdvanceFor, listSideExpensesFor's `canRecord`, writerMemberRow);
 * a Pool expense also needs the Trip creator or the Money holder (canRecordPoolExpenseFor).
 */
export function addExpenseOptions(input: {
  viewer: { isCreator: boolean; isMoneyHolder: boolean; isLeft?: boolean };
  phase: HomePhase;
  archived?: boolean;
}): AddExpenseOptions {
  const { viewer, phase } = input;
  const writable = phase !== "closed" && !input.archived && !viewer.isLeft;
  return { pool: writable && (viewer.isCreator || viewer.isMoneyHolder), advance: writable, side: writable };
}

export const anyAddExpense = (o: AddExpenseOptions) => o.pool || o.advance || o.side;

/**
 * `?from=mine`, on the three forms the "เพิ่มรายจ่าย" sheet links to: closing one with nothing saved goes back
 * to the Trip home, not the list behind it. An allow-list of one word, never a URL: anything else (an array,
 * another word, a link) is "not from the sheet". Saving is not touched: it goes where it always did.
 */
export const isFromMine = (from: unknown): boolean => from === "mine";

/** A form's link with `from=mine` added, after any query it already has. */
export const fromMineHref = (href: string): string => `${href}${href.includes("?") ? "&" : "?"}from=mine`;

/** Where a form's close goes: the Trip home when it was opened from the sheet, else its own `fallback`. */
export const backFromMine = (from: unknown, tripPath: string, fallback: string): string => (isFromMine(from) ? tripPath : fallback);
