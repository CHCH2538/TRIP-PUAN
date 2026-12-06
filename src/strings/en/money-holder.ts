// Trip settings (S17), the Money holder section (SUC-43): who holds the money, since when that is
// locked, and the account it comes into. Changing WHO stays on the Members sheet (S16); changing the
// account is the Money holder's own flow (SUC-48). Masked IDs only.
import type { Strings } from "@/strings";

export const moneyHolder = {
  title: "Money holder",
  /** Under the holder's name once the first Payment is confirmed: nobody can change who anymore. */
  locked: "Locked since {date}",
  /** Under the holder's name before that: the row links to the Members screen. */
  changeInMembers: "Change the Money holder in Members",
  /** The receiving account row's sub while no PromptPay is set yet. */
  notSet: "Not added yet",
  /** Under the account for anyone who isn't the Money holder (the row has no link for them). */
  onlyHolder: "Only {name} can change the Trip account.",
  note: "This account is used for this Trip only. Your personal account (where friends pay you back) is edited in \u201cMy account\u201d.",
} as const satisfies Strings["moneyHolder"];
