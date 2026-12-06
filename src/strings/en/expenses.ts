// Pool expenses (SUC-20): Add and edit expense (S11), Expense detail (S13) and the delete step.
// Thai terms: รายจ่าย (Pool expense), กองกลาง (Pool wallet), คนถือเงิน (Money holder), หาร (split),
// หมวด (category), บันทึกกองกลาง (Pool log), ประวัติการแก้ไข (Change history).
import type { Strings } from "@/strings";

export const expenses = {
  viewer: "{name} (you)",
  /** One generic line for `{ ok: false, error: "failed" | "forbidden" }`. */
  failed: "Couldn't save. Try again.",
  /** `{ ok: false, error: "closed" }`: the Trip was Closed while the form was open. */
  closed: "This Trip is Closed. Money records can't be added, edited or deleted.",
  /** `invalid` / `version` / `changed`: someone saved this Pool expense after the edit sheet opened (SUC-57). */
  changed: {
    title: "Someone edited this expense before you saved",
    body: "Your changes weren't saved. Load the latest, then make your changes again.",
    action: "Load the latest",
  },

  /** The six categories every Trip starts with, by `defaultKey`. Added ones carry their own name. */
  categories: {
    food: "Food",
    drinks: "Drinks",
    stay: "Stay",
    transport: "Transport",
    activities: "Activities",
    other: "Other",
  },

  /** "Split 6 ways · ฿990 each", or "Split 4 ways · ฿14.85–฿14.86 each" when the satang don't divide evenly. */
  split: {
    even: "Split {count} {count|way|ways} · {amount} each",
    uneven: "Split {count} {count|way|ways} · {min}–{max} each",
  },

  form: {
    titleNew: "Add Pool expense",
    titleEdit: "Edit Pool expense",
    amountLabel: "Amount",
    amountHelp: "Enter the full amount. The app splits it for you.",
    /** Over the Pool wallet: allowed, not an error. */
    overPool: "{amount} over the Pool wallet. {holder} covers it with their own money for now.",
    titleLabel: "What for",
    titlePlaceholder: "e.g. Dinner",
    dateLabel: "Date paid",
    categoryLabel: "Category",
    categoryRemembered: "Picked the category you used last",
    addCategory: "Add category",
    newCategoryLabel: "New category name",
    newCategoryHelp: "Anyone in the Trip can pick it · Up to 40 characters",
    newCategorySubmit: "Add",
    newCategoryAdding: "Adding…",
    newCategoryCancel: "Cancel",
    categoryAdded: "Added “{name}”. Anyone in the Trip can pick it.",
    /** A name the Trip already has (spaces and case ignored): that one is chosen instead. */
    categoryDuplicate: "That category already exists. Picked “{name}” for you.",
    categoryIssues: {
      required: "Enter a category name",
      too_long: "Name's too long. Keep it to 40 characters.",
      duplicate: "That category already exists",
      failed: "Couldn't add the category. Try again.",
      other: "Check the category name again",
    },
    splitLabel: "Split with",
    splitAll: "Everyone ({count})",
    splitSome: "Pick people",
    pickMembers: "Pick who's splitting",
    picked: "{count} of {total} picked",
    noteLabel: "Note (optional)",
    footnoteNew: "Everyone in the Trip sees this in the Pool log as money out.",
    footnoteEdit: "Edits show in the Change history, which everyone can see.",
    submitNew: "Save expense",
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
        invalid: "Use numbers only, e.g. 1,500",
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
        /** MAX_SPLIT_MEMBERS (pool-expenses.ts): one save can hold this many shares at most. */
        too_big: "Up to 98 people per item. Split it into a few items instead.",
      },
      other: "Check this field again",
    },
  },

  /** One-time toasts after a Server Action redirects. */
  toast: {
    added: "Pool expense saved",
    /** No title: the URL would have to carry it, and anyone could put words in a link. */
    deleted: "Pool expense deleted",
    edited: "Changes saved",
  },

  detail: {
    title: "Pool expense",
    fromPool: "Paid from the Pool wallet",
    counted: "Taken from Pool wallet",
    edited: "Edited",
    recordedBy: "Recorded by",
    recordedByValue: "{name} · {time}",
    category: "Category",
    spentOn: "Date paid",
    paidFrom: "Paid from",
    pool: "Pool wallet",
    split: "Split with",
    splitAll: "Everyone ({count})",
    /** Charged to some Members: their names, "Noon, Bom, Guy". */
    nameSeparator: ", ",
    perPerson: "Per person",
    note: "Note",
    shares: "Each person's share",
    history: "See this item's Change history",
    manage: {
      title: "Manage this Pool expense",
      edit: "Edit Pool expense",
      delete: "Delete Pool expense",
      deleteSub: "The money goes back to the Pool wallet",
    },
  },

  /** The confirm step. Change history keeps the expense. */
  delete: {
    title: "Delete Pool expense “{title}”?",
    body: "{amount} goes back to the Pool wallet, and the Balances of everyone splitting it change. You can still see it in the Change history.",
    confirm: "Delete expense",
    cancel: "Cancel",
    close: "Close",
    deleting: "Deleting…",
    /** The viewer can no longer manage money in this Trip. */
    forbidden: "You can't delete this anymore. You no longer manage this Trip's money.",
  },
} as const satisfies Strings["expenses"];
