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
