// Side expenses (SUC-23): money one Member paid for some Members, outside the Pool wallet.
// Thai terms: จ่ายแยก (Side expense; draft term from docs/design/mood-concept.html, always with
// "ไม่ผ่านกองกลาง" nearby), กองกลาง (Pool wallet), บันทึกกองกลาง (Pool log), ยอด (Balance only),
// ได้คืน (owed), เคลียร์เงิน (Settlement), ประวัติการแก้ไข (Change history).
// A Side expense never shows in the Pool log and never changes the Pool wallet.
import type { Strings } from "@/strings";

export const sideExpenses = {
  /** One generic line for `{ ok: false, error: "failed" }`. */
  failed: "Couldn't save. Try again.",
  /** `{ ok: false, error: "closed" }`: the Trip was Closed while the form or sheet was open. */
  closed: "This Trip is Closed. Money records can't be added, edited or deleted.",
  /** `{ ok: false, error: "forbidden" }`: only the Member who recorded it may change it. */
  forbidden: "You can't edit this. Only the Member who recorded it can edit or delete it.",

  /** The outlined "between friends" block: on the form, the list and the detail. */
  note: {
    title: "Side expense, outside the Pool wallet",
    body: "Money Members paid for each other. The Pool wallet doesn't change, only the Balances of those splitting it.",
  },

  form: {
    titleNew: "Record Side expense",
    titleEdit: "Edit Side expense",
    paidBy: "Paid by",
    /** The payer is always the person recording it: "Noon (you) · Own money". */
    paidByValue: "{name} · Own money",
    amountLabel: "Amount",
    amountHelp: "Enter the full amount you paid. The app splits it for you.",
    /** Under the split line, once there is one: what comes back to the payer. */
    owedBack: "{count} {count|person owes|people owe} you {amount} in total",
    /** Only the payer is ticked: nobody owes anything yet. */
    owedBackNone: "Nobody owes you yet. Pick who else used it.",
    titleLabel: "What for",
    titlePlaceholder: "e.g. Massage",
    categoryLabel: "Category",
    dateLabel: "Date paid",
    splitLabel: "Split with",
    splitHelp: "Pick everyone who used it, including you if you did.",
    pickAll: "Pick all",
    pickClear: "Clear",
    picked: "{count} of {total} picked",
    left: "Left the Trip",
    leftHelp: "Members who left the Trip still split this. If you take them off, you can't add them back.",
    noteLabel: "Note (optional)",
    footnoteNew: "Everyone in the Trip sees this, but it's not in the Pool log.",
    footnoteEdit: "Edits show in the Change history, which everyone can see.",
    submitNew: "Save Side expense",
    submitEdit: "Save changes",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to save",
    issues: {
      title: {
        required: "Enter what it's for",
        too_long: "Too long. Keep it to 80 characters.",
      },
      amount: {
        required: "Enter an amount",
        invalid: "Use numbers only, e.g. 2,000",
        too_small: "Enter more than ฿0",
      },
      spentOn: {
        required: "Pick the date paid",
        invalid: "Pick a date from the calendar",
        future: "The date can't be after today",
      },
      categoryId: {
        invalid: "Pick the category again",
      },
      note: {
        too_long: "Note's too long. Keep it to 200 characters.",
      },
      member: {
        too_small: "Pick at least 1 person",
        /** Only the payer was picked: nobody would owe anything. */
        only_payer: "Pick at least 1 other person",
        too_big: "Up to 98 people per item. Split it into a few items instead.",
      },
      other: "Check this field again",
    },
  },

  /** One-time toasts after a Server Action redirects. No title in the URL. */
  toast: {
    added: "Side expense saved",
    edited: "Changes saved",
    deleted: "Side expense deleted",
  },

  /** The list screen, and the rows it shares with the Trip home section. */
  list: {
    title: "Side expenses",
    add: "Record Side expense",
    empty: {
      title: "No Side expenses yet",
      body: "Paid for friends outside the Pool wallet, like a massage? Record it here and everyone's Balance is worked out for you.",
    },
    emptyClosed: {
      title: "No Side expenses in this Trip",
      body: "Nobody recorded a Side expense before the Trip was Closed.",
    },
    locked: "Trip is Closed. View only.",
    more: "See more",
    row: {
      /** "Paid by Beam · Split 5 ways". */
      paidBy: "Paid by {name}",
      split: "Split {count} {count|way|ways}",
      edited: "Edited",
      /** What the row means for the viewer, in words under the amount. */
      owedToMe: "You get back {amount}",
      mine: "Your share {amount}",
      notIn: "Not splitting",
    },
  },

  /** The Trip home section. */
  section: {
    title: "Side expenses",
    all: "See all",
    empty: "No Side expenses yet. Paid for friends outside the Pool wallet? Record it here.",
    add: "Record Side expense",
  },

  detail: {
    title: "Side expense",
    kind: "Side expense",
    edited: "Edited",
    paidBy: "Paid by",
    recordedAt: "Recorded",
    spentOn: "Date paid",
    category: "Category",
    paidFrom: "Paid from",
    paidFromValue: "Own money, not the Pool wallet",
    split: "Split with",
    /** The names, "Beam, Ton, Mind". */
    nameSeparator: ", ",
    perPerson: "Per person",
    note: "Note",
    shares: "Each person's share",
    /** On the payer's own row, a pill; on everyone else's, the word under the amount. */
    payer: "Payer",
    payerOwn: "Own share",
    /** "Owes Beam". */
    owes: "Owes {name}",
    /** The viewer paid: "Owes you" reads better than their own name. */
    owesViewer: "Owes you",
    settle: "Already in each person's Balance. Pay it back during the Trip, or at the Settlement.",
    history: "See this item's Change history",
    /** Everyone but the Member who recorded it. */
    onlyRecorder: "Only {name}, who recorded this, can edit or delete it.",
    locked: "Trip is Closed. This can't be edited or deleted.",
    manage: {
      title: "Manage this Side expense",
      edit: "Edit Side expense",
      delete: "Delete Side expense",
      deleteSub: "Balances of those splitting it change back. The Pool wallet doesn't change.",
    },
  },

  /** The confirm step. Change history keeps it. */
  delete: {
    title: "Delete Side expense “{title}”?",
    body: "The Balances of the {count} {count|person|people} splitting this {amount} change back. The Pool wallet doesn't change. You can still see it in the Change history.",
    confirm: "Delete Side expense",
    cancel: "Cancel",
    close: "Close",
    deleting: "Deleting…",
  },
} as const satisfies Strings["sideExpenses"];
