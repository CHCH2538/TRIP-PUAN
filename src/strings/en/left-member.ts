// Left member (SUC-26). A Member with money recorded can't be removed: the Trip creator records that
// they left instead. Their payments stay in the Pool log and their Balance stays in the Settlement.
// Not a delete: no danger style, and the Trip creator can bring them back. Calm words, no blame.
import type { Strings } from "@/strings";

export const leftMember = {
  /** On every row that names a Left member: Members list, pickers, Balance rows, Collections. */
  pill: "Left the Trip",
  /** Where a pill can't go (plain-text lists, such as the Pool log's Member filter). */
  nameLeft: "{name} (left the Trip)",

  // The Member sheet (Trip creator).
  sheet: {
    markLeft: "Record that {name} left the Trip",
    markLeftSub: "Can't remove them: money is recorded. {name}'s money and Balance all stay.",
    cantLeave: "Can't record that they left",
    cantLeaveCreator: "The Trip creator always stays in the Trip.",
    cantLeaveHolder: "{name} is the Money holder and stays until the Settlement is done.",
    cantLeavePending: "Cancel the request for {name} to be Money holder first.",
    /** Under the name at the top of a Left member's sheet. */
    leftNote: "{name}'s money and Balance are still in the Trip.",
    bringBack: "Bring {name} back into the Trip",
    bringBackSub: "{name} will be back in “Everyone” when splitting expenses, and in new Collections.",
    bringBackPending: "Bringing back…",
    /** SUC-54: in place of bring back, and the refusal if the screen was stale. */
    cantBringBackDeleted: "This person deleted their account, so they can't be brought back.",
  },

  // The confirm step. Two short lists: what changes from now on, and what stays.
  confirm: {
    title: "Did {name} leave the Trip?",
    changesHeading: "From now on",
    changes: [
      "New expenses split with “Everyone” won't include {name}. You can still tick them by hand if needed.",
      "New Collections won't ask {name} to pay.",
      "{name} can still open the Trip and see their own Balance, but only to look.",
    ],
    staysHeading: "Stays the same",
    stays: [
      "Money {name} paid into the Pool wallet stays in the Pool log.",
      "Expenses already split with {name} stay split the same way.",
      "In open Collections, what {name} has to pay stays.",
      "{name}'s Balance still counts in the Settlement.",
    ],
    undo: "Recorded by mistake? You can bring {name} back any time.",
    submit: "Record as left",
    pending: "Saving…",
    cancel: "Cancel",
  },

  toast: {
    marked: "Recorded that {name} left the Trip",
    broughtBack: "{name} is back in the Trip",
  },

  // The Pool expense form's "Split with" (S11). Everyone means the Members now; Left members are ticked by hand.
  picker: {
    /** Under Everyone while the Trip has Left members. {names}: their names, joined. */
    allNote: "“Everyone” doesn't include {names}, who left the Trip. To split with them too, tap “Pick people”.",
    /** In Pick people, over the Left members' own group (also its label). */
    groupHelp: "Left the Trip, so not in “Everyone”. Tick them if this expense includes them.",
  },

  /** New Collection (S07): Left members aren't asked to pay. {names}: their names, joined. */
  newCollectionNote: "This Collection won't ask {names} to pay, since they left the Trip.",

  // The Left member's own view of the Trip: the top of each screen.
  banner: {
    title: "You left this Trip",
    body: "View only. What you paid and your Balance are still here, and still count in the Settlement.",
    balance: "My Balance",
    nothingRecorded: "No money recorded yet",
  },

  // What a Left member owes is paid to the Money holder by hand, who records it: they send no Slip.
  /** In place of the pay action, on a Collection (home row and detail) where they still owe. {name}: the Money holder. */
  payNote: "Pay {name} directly, and {name} will record it.",

  // The bot, 1:1 only (a group hears nothing). No Trip or Member names: the reply comes from a Slip image.
  bot: {
    /** A Left member sends a Slip image, or taps a Collection pick from before they left. */
    noSlip: "You left this Trip, so you can't send Slips in this chat. If you still owe, pay the Money holder directly and they'll record it.",
  },

  /** Names in one line: "Bom, Nun". */
  nameJoin: ", ",
} as const satisfies Strings["leftMember"];
