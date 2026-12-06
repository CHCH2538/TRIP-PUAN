// Collections (SUC-10): New Collection (S07), Collection detail (S08) and recording a payment by hand.
// Words (PM, 5 Dec 2026):
// - A Collection is รอบเก็บเงิน as a noun ("ลบรอบเก็บเงินนี้"); "เก็บเงินรอบที่ 1" is only its default name.
// - ยอด means a Balance only. Collection amounts are ต้องจ่าย, จ่ายแล้ว, จำนวน or เงิน.
// - The Money holder tag is "แพร · คนถือเงิน" in a list row's title, and "แพร (คนถือเงิน)" inside a sentence.
import type { Strings } from "@/strings";

export const collections = {
  defaultName: "Collection {number}",
  /** One generic line for `{ ok: false, error: "failed" | "forbidden" }`. */
  failed: "Couldn't save. Try again.",
  /** The Trip home toast after a Collection is deleted (`?deleted=<number>`). */
  deleted: "Collection {number} deleted",

  /** S08 created: the message LINE's share screen pre-fills. Never a Balance. */
  share: {
    button: "Share in group",
    /** No amount (SUC-77): the pay link shows each Member their own. */
    text: "{name}\nDue {date}\nTap to pay: {url}",
  },

  new: {
    title: "Start a Collection",
    amountLabel: "Amount per person",
    amountHelp: "Everyone pays the same. Change it per person below.",
    total: "{amount} total from {count} {count|person|people}",
    perMember: "Set amounts per person",
    perMemberChanged: "{count} changed",
    perMemberHelp: "Leave blank to pay the same as everyone · Enter 0 if this person doesn't pay",
    /** Screen readers only, before the Member's name: "Amount for Ton". */
    memberAmountLabel: "Amount for",
    dueLabel: "Due date",
    dueHelp: "The bot reminds anyone who hasn't paid before this day.",
    nameLabel: "Collection name (optional)",
    nameHelp: "Leave blank to use {name}. This name shows in the LINE group too, so don't put a person's name in it.",
    submit: "Start a Collection",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to start the Collection",
    /** The Shortfall prompt (`?topUp=1`): the amount is prefilled with the Shortfall per Member. */
    topUp: "Collect more to cover the {amount} Shortfall",
    issues: {
      amount: {
        required: "Enter an amount per person",
        invalid: "Use numbers, like 1,500",
        too_small: "Enter more than ฿0",
      },
      dueDate: {
        required: "Pick a due date",
        invalid: "Pick a day from the calendar",
        past: "The due date must be today or later",
      },
      memberAmount: {
        invalid: "Use numbers, or 0 if they don't pay",
      },
      name: {
        too_long: "Name's too long. Make it shorter.",
      },
      other: "Check this field again",
    },
  },

  detail: {
    perMember: "{amount} each",
    tripEndedNoPay: "This Trip is closed or archived, so you can't pay in the app.",
    due: "Due {date}",
    collected: "of {total} in the Pool wallet · {paid} of {count} paid",
    /** The progress bar's name: it measures money, so it says money (the people count is in `collected`). */
    progress: "{amount} of {total} in the Pool wallet",
    overdueTitle: "{days} {days|day|days} overdue",
    /** Due today or the server sent no day count. */
    overdueTitleToday: "Overdue",
    overdueBody: "Due {date} · {count} still to pay",
    createdTitle: "Collection {number} started",
    createdBody: "Share it in the LINE group so everyone sees what to pay and can tap to pay. It's sent in your name.",
    sections: {
      unpaid: "Not paid ({count})",
      partial: "Part paid ({count})",
      waiting: "Checking Slip ({count})",
      paid: "Paid ({count})",
      exempt: "Nothing to pay ({count})",
    },
    sub: {
      unpaid: "No Slip yet",
      unpaidOwes: "To pay {amount}",
      overdue: "Overdue",
      overdueOwes: "To pay {amount} · Overdue",
      waiting: "Slip sent, waiting for the Money holder",
      received: "Received {amount}",
      slip: "Slip confirmed {date}",
      manual: "{name} recorded it {date}",
      over: "{amount} extra goes to {name}'s Balance",
    },
    method: {
      transfer: "Transfer",
      cash: "Cash",
    },
    pill: {
      owes: "To pay {amount}",
      left: "{amount} left",
      waiting: "Checking Slip",
      paid: "Paid",
    },
    viewer: "{name} (you)",
    moneyHolder: "{name} · Money holder",
    record: "Record",
    recordFor: "Record that {name} paid",
    /** The viewer's own pay button (S08 → S09). */
    pay: "Pay {amount}",
    /** The viewer's own Slip waits for the Money holder (S08 → S10). */
    viewSlip: "View sent Slip",
    holderPendingTitle: "Waiting for the new Money holder to accept",
    holderPendingBody: "Payments can't be recorded until then.",
    /** SUC-56 M5: the Settlement has started, so no payment is recorded by hand (the record buttons are gone). */
    settlingTitle: "The Settlement has started, so no more payments can be recorded",
    settlingBody: "Send the transfers listed on the Settlement page instead.",
    /** S08 manage: the Trip creator or Money holder, at the end of the screen. */
    manage: {
      title: "Manage this Collection",
      edit: "Edit name and due date",
      delete: "Delete this Collection",
      deleteOk: "You can delete it: nobody has paid yet.",
      deleteBlocked: "Can't delete it: someone has paid or sent a Slip.",
    },
  },

  /** S08 edit sheet: name and due date only. Amounts are fixed once the Collection has started. */
  edit: {
    title: "Edit Collection {number}",
    nameLabel: "Collection name (optional)",
    nameHelp: "Leave blank to use {name}. This name shows in the LINE group too, so don't put a person's name in it.",
    dueLabel: "Due date",
    dueHelp: "The bot reminds anyone who hasn't paid before this day.",
    amountsFixed: "Amounts can't change once the Collection has started.",
    history: "Edits show in the Change history, which everyone can see.",
    submit: "Save changes",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to save",
    issues: {
      name: {
        too_long: "Name's too long. Make it shorter.",
      },
      dueDate: {
        required: "Pick a due date",
        invalid: "Pick a day from the calendar",
        past: "The due date must be today or later",
      },
      other: "Check this field again",
    },
  },

  /** S08 delete: the confirm step. Only while nobody has paid or sent a Slip. */
  delete: {
    title: "Delete Collection {number}?",
    body: "Nobody has paid yet. Deleting removes it from the Trip, but it stays in the Change history.",
    confirm: "Delete Collection",
    cancel: "Cancel",
    close: "Close",
    deleting: "Deleting…",
    /** Someone paid or sent a Slip after the sheet opened. */
    forbidden: "Can't delete it now: someone has paid or sent a Slip.",
  },

  record: {
    title: "Record a Payment",
    owes: "To pay",
    amountLabel: "Received",
    statusPaid: "Full amount. {name} will show as Paid.",
    statusOver: "Full amount. {name} will show as Paid · {amount} extra goes to {name}'s Balance",
    statusPartial: "Less than {owed}, so Part paid · {name} will have {left} left",
    statusHint: "Enter the amount received, like 5,000",
    methodLabel: "How did they pay?",
    transfer: "Bank transfer",
    transferTo: "Transfer to {name}'s account",
    cash: "Cash",
    dateLabel: "Date received",
    noteLabel: "Note (optional)",
    footnote: "Everyone in the Trip sees that you recorded this. It shows in the Pool log as money in.",
    submit: "Record {amount} from {name}",
    submitPlain: "Record Payment",
    saving: "Saving…",
    errorSummary: "Fix {count} {count|field|fields} to save",
    done: "Recorded: {name} paid {amount}",
    doneLeft: "Recorded: {name} paid {amount}, {left} left",
    issues: {
      amount: {
        required: "Enter the amount received",
        invalid: "Use numbers, like 5,000",
        too_small: "Enter more than ฿0",
        settling: "The Settlement has started, so no more payments can be recorded. Send the transfers listed on the Settlement page instead.",
      },
      receivedDate: {
        invalid: "Pick a day from the calendar",
        future: "The date received must be today or earlier",
      },
      method: {
        required: "Pick how they paid",
      },
      note: {
        too_big: "Note's too long. Use 200 characters or fewer.",
      },
      other: "Check this field again",
    },
  },
} as const satisfies Strings["collections"];
